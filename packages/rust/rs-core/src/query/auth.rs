//! Auth tokens for outgoing gRPC requests.
//! Tokens are cached and reused whenever possible.

use std::collections::HashMap;
use std::sync::{Arc, LazyLock, RwLock};

use tonic::metadata::AsciiMetadataValue;
use tonic::{Request, Status};

use crate::api::CoreError;
use crate::lock::RwLockRecover;
use crate::query::application;
use crate::query::event::key::PublicKey;
use crate::query::trace;
use crate::time::now_secs;

/// Stop reusing a cached token this many seconds before it expires.
const EXPIRY_MARGIN_SECONDS: u64 = 60;

/// A bearer token and when it expires (seconds since the unix epoch).
#[derive(uniffi::Record)]
pub struct AuthToken {
    pub token: String,
    pub expires_at: u64,
}

/// Wrapper type for an external callback that mints JWTs.
/// Callers should cache minted tokens per-server and reuse them until they expire.
/// Each minter is specific to a login.
// wasm32 runs uniffi single-threaded, where the generated foreign impl returns
// non-Send futures, so the trait must be declared the same way.
#[uniffi::export(with_foreign)]
#[cfg_attr(not(target_arch = "wasm32"), async_trait::async_trait)]
#[cfg_attr(target_arch = "wasm32", async_trait::async_trait(?Send))]
pub trait TokenMinter: Send + Sync {
    async fn mint(&self, server_url: String) -> Result<AuthToken, CoreError>;
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, uniffi::Record)]
pub struct Login {
    pub identity: String,
    pub public_key: PublicKey,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
struct TokenCacheKey {
    server_url: String,
    login: Login,
}

impl TokenCacheKey {
    fn new(server_url: &str, login: &Login) -> Self {
        Self {
            server_url: server_url.to_string(),
            login: login.clone(),
        }
    }
}

struct CachedBearer {
    bearer: AsciiMetadataValue,
    expires_at: u64,
}

/// Global auth token cache.
static TOKENS: LazyLock<RwLock<HashMap<TokenCacheKey, CachedBearer>>> =
    LazyLock::new(Default::default);

/// Global token minters by login.
static MINTERS: LazyLock<RwLock<HashMap<Login, Arc<dyn TokenMinter>>>> =
    LazyLock::new(Default::default);

/// Set the minter used to authorize as `login`.
pub fn register_minter(login: Login, minter: Arc<dyn TokenMinter>) {
    MINTERS.write_recover().insert(login, minter);
}

/// Remove the minter and all cached tokens for `login`.
pub fn unregister_minter(login: &Login) {
    MINTERS.write_recover().remove(login);
    clear_auth_tokens_for(login);
}

/// Drop every cached token that authenticates as `login`.
pub fn clear_auth_tokens_for(login: &Login) {
    TOKENS.write_recover().retain(|key, _| &key.login != login);
}

/// Adds `authorization: Bearer <token>` (when authenticated), `traceparent`
/// and the application id (with its version) to each outgoing request.
#[derive(Clone)]
pub struct AuthInterceptor {
    /// Cache key that is used to retrieve the auth token to attach.
    /// Leave as `None` to omit the auth header.
    key: Option<TokenCacheKey>,
}

impl tonic::service::Interceptor for AuthInterceptor {
    fn call(&mut self, mut request: Request<()>) -> Result<Request<()>, Status> {
        if let Some(key) = &self.key
            && let Some(cached) = TOKENS.read_recover().get(key)
        {
            request
                .metadata_mut()
                .insert("authorization", cached.bearer.clone());
        }
        if let Some(traceparent) = trace::traceparent() {
            request.metadata_mut().insert("traceparent", traceparent);
        }
        if let Some(id) = application::application_id() {
            request.metadata_mut().insert(application::HEADER, id);
        }
        Ok(request)
    }
}

/// The interceptor for a channel to `server_url` that adds our auth token.
pub async fn interceptor_for(
    server_url: &str,
    login: Option<&Login>,
) -> Result<AuthInterceptor, CoreError> {
    // Mint a token and remember its cache key, if needed
    let key = match login {
        Some(login) => {
            bearer_for(server_url, login).await?;
            Some(TokenCacheKey::new(server_url, login))
        }
        None => None,
    };

    Ok(AuthInterceptor { key })
}

/// Ensure we have a cached token matching the specified server and login,
/// then return it.
async fn bearer_for(server_url: &str, login: &Login) -> Result<AsciiMetadataValue, CoreError> {
    let key = TokenCacheKey::new(server_url, login);
    let now = now_secs();
    if let Some(cached) = TOKENS.read_recover().get(&key)
        && now < cached.expires_at.saturating_sub(EXPIRY_MARGIN_SECONDS)
    {
        return Ok(cached.bearer.clone());
    }

    let minter = MINTERS.read_recover().get(login).cloned().ok_or_else(|| {
        CoreError::InvalidInput(format!("no token minter registered for {}", login.identity))
    })?;

    let token = minter.mint(server_url.to_string()).await?;
    let bearer: AsciiMetadataValue = format!("Bearer {}", token.token)
        .parse()
        .map_err(|e| CoreError::InvalidInput(format!("Invalid auth token: {e}")))?;

    TOKENS.write_recover().insert(
        key,
        CachedBearer {
            bearer: bearer.clone(),
            expires_at: token.expires_at,
        },
    );

    Ok(bearer)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
    use tonic::service::Interceptor;

    /// Counts mints; hands out tokens named `<identity>-<server>-<n>` that
    /// expire `ttl` seconds from now. Each test uses its own identity, so
    /// tests don't share entries in the global minter and token caches.
    struct CountingMinter {
        identity: String,
        mints: AtomicUsize,
        ttl: AtomicU64,
        fail: bool,
    }

    #[async_trait::async_trait]
    impl TokenMinter for CountingMinter {
        async fn mint(&self, server_url: String) -> Result<AuthToken, CoreError> {
            if self.fail {
                return Err(CoreError::Callback("mint failed".to_string()));
            }
            let mint = self.mints.fetch_add(1, Ordering::SeqCst) + 1;
            Ok(AuthToken {
                token: format!("{}-{server_url}-{mint}", self.identity),
                expires_at: now_secs() + self.ttl.load(Ordering::SeqCst),
            })
        }
    }

    fn login(identity: &str) -> Login {
        Login {
            identity: identity.to_string(),
            public_key: PublicKey {
                key_type: 1,
                key: identity.as_bytes().to_vec(),
            },
        }
    }

    fn counting_minter(identity: &str, ttl: u64, fail: bool) -> Arc<CountingMinter> {
        Arc::new(CountingMinter {
            identity: identity.to_string(),
            mints: AtomicUsize::new(0),
            ttl: AtomicU64::new(ttl),
            fail,
        })
    }

    /// Register a counting minter for a new login named `identity`.
    fn minter(identity: &str, ttl: u64) -> (Arc<CountingMinter>, Login) {
        let counting = counting_minter(identity, ttl, false);
        let login = login(identity);
        register_minter(login.clone(), counting.clone());
        (counting, login)
    }

    fn stamped(interceptor: &mut AuthInterceptor) -> Option<String> {
        let request = interceptor.call(Request::new(())).unwrap();
        request
            .metadata()
            .get("authorization")
            .map(|value| value.to_str().unwrap().to_string())
    }

    async fn bearer(server_url: &str, login: &Login) -> String {
        bearer_for(server_url, login)
            .await
            .unwrap()
            .to_str()
            .unwrap()
            .to_string()
    }

    const SERVER: &str = "https://a.example";

    #[tokio::test]
    async fn stamps_and_caches_a_bearer() {
        let (counting, login) = minter("stamps", 3600);
        let mut interceptor = interceptor_for(SERVER, Some(&login)).await.unwrap();
        assert_eq!(
            stamped(&mut interceptor).as_deref(),
            Some("Bearer stamps-https://a.example-1")
        );
        assert_eq!(
            bearer(SERVER, &login).await,
            "Bearer stamps-https://a.example-1"
        );
        assert_eq!(counting.mints.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn interceptor_sees_refreshed_token() {
        let (_, login) = minter("refresh", 3600);
        let mut interceptor = interceptor_for(SERVER, Some(&login)).await.unwrap();
        clear_auth_tokens_for(&login);
        assert_eq!(stamped(&mut interceptor), None);
        assert_eq!(
            bearer(SERVER, &login).await,
            "Bearer refresh-https://a.example-2"
        );
        assert_eq!(
            stamped(&mut interceptor).as_deref(),
            Some("Bearer refresh-https://a.example-2")
        );
    }

    #[tokio::test]
    async fn expired_tokens_are_reminted() {
        let (counting, login) = minter("expired", 0);
        bearer(SERVER, &login).await;
        let renewed = bearer(SERVER, &login).await;
        assert_eq!(counting.mints.load(Ordering::SeqCst), 2);
        assert_eq!(renewed, "Bearer expired-https://a.example-2");
    }

    #[tokio::test]
    async fn identities_are_cached_separately() {
        let (alice_mints, alice) = minter("alice", 3600);
        let (bob_mints, bob) = minter("bob", 3600);
        let mut alice_interceptor = interceptor_for(SERVER, Some(&alice)).await.unwrap();
        let mut bob_interceptor = interceptor_for(SERVER, Some(&bob)).await.unwrap();
        assert_eq!(
            stamped(&mut alice_interceptor).as_deref(),
            Some("Bearer alice-https://a.example-1")
        );
        assert_eq!(
            stamped(&mut bob_interceptor).as_deref(),
            Some("Bearer bob-https://a.example-1")
        );
        assert_eq!(alice_mints.mints.load(Ordering::SeqCst), 1);
        assert_eq!(bob_mints.mints.load(Ordering::SeqCst), 1);

        // Clearing one identity leaves the other's tokens alone.
        clear_auth_tokens_for(&alice);
        assert_eq!(stamped(&mut alice_interceptor), None);
        assert_eq!(
            stamped(&mut bob_interceptor).as_deref(),
            Some("Bearer bob-https://a.example-1")
        );
    }

    #[tokio::test]
    async fn mint_errors_propagate() {
        let login = login("failing");
        register_minter(login.clone(), counting_minter("failing", 3600, true));
        assert!(bearer_for(SERVER, &login).await.is_err());
        assert!(interceptor_for(SERVER, Some(&login)).await.is_err());
    }

    #[tokio::test]
    async fn missing_minters_are_an_error() {
        let login = login("unregistered");
        assert!(bearer_for(SERVER, &login).await.is_err());
        assert!(interceptor_for(SERVER, Some(&login)).await.is_err());
    }

    #[tokio::test]
    async fn unregistering_drops_minter_and_tokens() {
        let (_, login) = minter("unregister", 3600);
        let mut interceptor = interceptor_for(SERVER, Some(&login)).await.unwrap();
        unregister_minter(&login);
        assert_eq!(stamped(&mut interceptor), None);
        assert!(bearer_for(SERVER, &login).await.is_err());
    }

    #[tokio::test]
    async fn reregistering_keeps_cached_tokens() {
        let (_, login) = minter("reregister", 3600);
        bearer(SERVER, &login).await;
        let replacement = counting_minter("reregister", 3600, false);
        register_minter(login.clone(), replacement.clone());
        assert_eq!(
            bearer(SERVER, &login).await,
            "Bearer reregister-https://a.example-1"
        );
        assert_eq!(replacement.mints.load(Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn sends_nothing_without_a_token() {
        let mut interceptor = interceptor_for(SERVER, None).await.unwrap();
        assert_eq!(stamped(&mut interceptor), None);
    }

    #[test]
    fn stamps_the_application_id_once_set() {
        let stamped = || {
            let request = AuthInterceptor { key: None }
                .call(Request::new(()))
                .unwrap();
            let id = request.metadata().get(application::HEADER);
            id.map(|id| id.to_str().unwrap().to_string())
        };
        assert_eq!(stamped(), None);
        application::set_application_id(Some("org.futo.polycentric".into()));
        assert_eq!(stamped().as_deref(), Some("org.futo.polycentric"));
        application::set_application_version(Some("2.27.0+08f205d8".into()));
        assert_eq!(
            stamped().as_deref(),
            Some("org.futo.polycentric@2.27.0+08f205d8")
        );
        application::set_application_version(Some(String::new()));
        assert_eq!(stamped().as_deref(), Some("org.futo.polycentric"));
        application::set_application_id(Some("not\na header".into()));
        assert_eq!(stamped(), None);
        application::set_application_id(None);
        application::set_application_version(Some("2.27.0".into()));
        assert_eq!(stamped(), None);
        application::set_application_version(None);
    }

    #[test]
    fn stamps_a_traceparent_on_every_request() {
        let mut interceptor = AuthInterceptor { key: None };
        let request = interceptor.call(Request::new(())).unwrap();
        let traceparent = request
            .metadata()
            .get("traceparent")
            .expect("traceparent")
            .to_str()
            .unwrap();
        assert_eq!(traceparent.len(), 55);
        assert!(traceparent.starts_with("00-"));
        assert!(trace::set_traceparent(Some(traceparent.to_string())).is_ok());
        trace::set_traceparent(None).unwrap();
    }
}
