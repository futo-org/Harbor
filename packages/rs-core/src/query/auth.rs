//! Auth tokens for outgoing gRPC requests.
//! Tokens are cached and reused whenever possible.

use std::collections::HashMap;
use std::sync::{Arc, LazyLock, RwLock};

use tonic::metadata::AsciiMetadataValue;
use tonic::{Request, Status};

use crate::api::CoreError;
use crate::lock::RwLockRecover;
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

/// Mints auth tokens for a specific identity and public key.
/// Implemented outside of rs-core.
/// Callers should convert to an `AuthSource` and then cache returned tokens
/// per-server.
// wasm32 runs uniffi single-threaded, where the generated foreign impl returns
// non-Send futures, so the trait must be declared the same way.
#[uniffi::export(with_foreign)]
#[cfg_attr(not(target_arch = "wasm32"), async_trait::async_trait)]
#[cfg_attr(target_arch = "wasm32", async_trait::async_trait(?Send))]
pub trait ForeignAuthSource: Send + Sync {
    fn identity(&self) -> String;
    fn public_key(&self) -> PublicKey;
    async fn mint(&self, server_url: String) -> Result<AuthToken, CoreError>;
}

/// Mints auth tokens for a specific identity and public key.
/// The identity and public key are stored directly so we don't need to run a callback.
pub struct AuthSource {
    pub identity: String,
    pub public_key: PublicKey,
    foreign: Arc<dyn ForeignAuthSource>,
}

impl AuthSource {
    pub async fn mint(&self, server_url: String) -> Result<AuthToken, CoreError> {
        self.foreign.mint(server_url).await
    }
}

impl From<Arc<dyn ForeignAuthSource>> for AuthSource {
    fn from(foreign: Arc<dyn ForeignAuthSource>) -> Self {
        Self {
            identity: foreign.identity(),
            public_key: foreign.public_key(),
            foreign,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
struct TokenCacheKey {
    server_url: String,
    identity: String,
    public_key: PublicKey,
}

impl TokenCacheKey {
    fn new(server_url: &str, auth: &AuthSource) -> Self {
        Self {
            server_url: server_url.to_string(),
            identity: auth.identity.clone(),
            public_key: auth.public_key.clone(),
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

/// Drop every cached token that authenticates as `(identity, public_key)`.
pub fn clear_auth_tokens_for(identity: &str, public_key: &PublicKey) {
    TOKENS
        .write_recover()
        .retain(|key, _| !(key.identity == identity && &key.public_key == public_key));
}

/// Adds `authorization: Bearer <token>` (when authenticated) and
/// `traceparent` to each outgoing request.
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
        Ok(request)
    }
}

/// The interceptor for a channel to `server_url` that adds our auth token.
pub async fn interceptor_for(
    server_url: &str,
    auth: Option<&AuthSource>,
) -> Result<AuthInterceptor, CoreError> {
    // Mint a token and remember its cache key, if needed
    let key = match auth {
        Some(auth) => {
            bearer_for(server_url, auth).await?;
            Some(TokenCacheKey::new(server_url, auth))
        }
        None => None,
    };

    Ok(AuthInterceptor { key })
}

/// Ensure we have a cached token matching the specified server and auth source
/// and return it.
async fn bearer_for(server_url: &str, auth: &AuthSource) -> Result<AsciiMetadataValue, CoreError> {
    let key = TokenCacheKey::new(server_url, auth);
    let now = now_secs();
    if let Some(cached) = TOKENS.read_recover().get(&key)
        && now < cached.expires_at.saturating_sub(EXPIRY_MARGIN_SECONDS)
    {
        return Ok(cached.bearer.clone());
    }

    let token = auth.mint(server_url.to_string()).await?;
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
    /// tests don't share entries in the global token cache.
    struct CountingSource {
        identity: String,
        mints: AtomicUsize,
        ttl: AtomicU64,
        fail: bool,
    }

    #[async_trait::async_trait]
    impl ForeignAuthSource for CountingSource {
        fn identity(&self) -> String {
            self.identity.clone()
        }

        fn public_key(&self) -> PublicKey {
            PublicKey {
                key_type: 1,
                key: self.identity.as_bytes().to_vec(),
            }
        }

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

    fn source(identity: &str, ttl: u64) -> (Arc<CountingSource>, AuthSource) {
        let counting = Arc::new(CountingSource {
            identity: identity.to_string(),
            mints: AtomicUsize::new(0),
            ttl: AtomicU64::new(ttl),
            fail: false,
        });
        let foreign: Arc<dyn ForeignAuthSource> = counting.clone();
        (counting, AuthSource::from(foreign))
    }

    fn stamped(interceptor: &mut AuthInterceptor) -> Option<String> {
        let request = interceptor.call(Request::new(())).unwrap();
        request
            .metadata()
            .get("authorization")
            .map(|value| value.to_str().unwrap().to_string())
    }

    async fn bearer(server_url: &str, auth: &AuthSource) -> String {
        bearer_for(server_url, auth)
            .await
            .unwrap()
            .to_str()
            .unwrap()
            .to_string()
    }

    const SERVER: &str = "https://a.example";

    #[tokio::test]
    async fn stamps_and_caches_a_bearer() {
        let (counting, auth) = source("stamps", 3600);
        let mut interceptor = interceptor_for(SERVER, Some(&auth)).await.unwrap();
        assert_eq!(
            stamped(&mut interceptor).as_deref(),
            Some("Bearer stamps-https://a.example-1")
        );
        assert_eq!(
            bearer(SERVER, &auth).await,
            "Bearer stamps-https://a.example-1"
        );
        assert_eq!(counting.mints.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn interceptor_sees_refreshed_token() {
        let (_, auth) = source("refresh", 3600);
        let mut interceptor = interceptor_for(SERVER, Some(&auth)).await.unwrap();
        clear_auth_tokens_for(&auth.identity, &auth.public_key);
        assert_eq!(stamped(&mut interceptor), None);
        assert_eq!(
            bearer(SERVER, &auth).await,
            "Bearer refresh-https://a.example-2"
        );
        assert_eq!(
            stamped(&mut interceptor).as_deref(),
            Some("Bearer refresh-https://a.example-2")
        );
    }

    #[tokio::test]
    async fn expired_tokens_are_reminted() {
        let (counting, auth) = source("expired", 0);
        bearer(SERVER, &auth).await;
        let renewed = bearer(SERVER, &auth).await;
        assert_eq!(counting.mints.load(Ordering::SeqCst), 2);
        assert_eq!(renewed, "Bearer expired-https://a.example-2");
    }

    #[tokio::test]
    async fn identities_are_cached_separately() {
        let (alice_mints, alice) = source("alice", 3600);
        let (bob_mints, bob) = source("bob", 3600);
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
        clear_auth_tokens_for(&alice.identity, &alice.public_key);
        assert_eq!(stamped(&mut alice_interceptor), None);
        assert_eq!(
            stamped(&mut bob_interceptor).as_deref(),
            Some("Bearer bob-https://a.example-1")
        );
    }

    #[tokio::test]
    async fn mint_errors_propagate() {
        let foreign: Arc<dyn ForeignAuthSource> = Arc::new(CountingSource {
            identity: "failing".to_string(),
            mints: AtomicUsize::new(0),
            ttl: AtomicU64::new(3600),
            fail: true,
        });
        let auth = AuthSource::from(foreign);
        assert!(bearer_for(SERVER, &auth).await.is_err());
        assert!(interceptor_for(SERVER, Some(&auth)).await.is_err());
    }

    #[tokio::test]
    async fn sends_nothing_without_a_token() {
        let mut interceptor = interceptor_for(SERVER, None).await.unwrap();
        assert_eq!(stamped(&mut interceptor), None);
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
