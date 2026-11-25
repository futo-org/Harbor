//! gRPC channel construction shared across transport-using modules.
//! On wasm32 we use `tonic-web-wasm-client`; on native targets we use
//! `tonic`'s built-in transport with optional TLS. Channels are wrapped in
//! an auth interceptor (see [`crate::query::auth`]).
//!
//! Raw channels are cached per server URL and cloned for every request, so a
//! burst against one server multiplexes over a single connection. Each call
//! wraps the clone in an interceptor for the caller's identity.

#[cfg(any(target_arch = "wasm32", feature = "native-transport"))]
use std::collections::HashMap;
#[cfg(any(target_arch = "wasm32", feature = "native-transport"))]
use std::sync::{LazyLock, RwLock};

#[cfg(any(target_arch = "wasm32", feature = "native-transport"))]
use crate::lock::RwLockRecover;
use tonic::service::interceptor::InterceptedService;

use crate::query::auth::{self, AuthSource};

#[cfg(target_arch = "wasm32")]
type RawChannel = tonic_web_wasm_client::Client;
#[cfg(all(not(target_arch = "wasm32"), feature = "native-transport"))]
type RawChannel = tonic::transport::Channel;

#[cfg(any(target_arch = "wasm32", feature = "native-transport"))]
pub type GrpcChannel = InterceptedService<RawChannel, auth::AuthInterceptor>;

/// Raw channels by server URL. Bounded by the distinct server URLs ever
/// used; never evicted.
#[cfg(any(target_arch = "wasm32", feature = "native-transport"))]
static CHANNELS: LazyLock<RwLock<HashMap<String, RawChannel>>> = LazyLock::new(Default::default);

/// Returns a gRPC channel to `server_url` that attaches auth tokens matching
/// the auth source source provided.
/// The underlying channels are cached per-server.
#[cfg(any(target_arch = "wasm32", feature = "native-transport"))]
pub async fn channel(server_url: &str, auth: Option<&AuthSource>) -> Result<GrpcChannel, String> {
    let interceptor = auth::interceptor_for(server_url, auth)
        .await
        .map_err(|e| e.to_string())?;

    Ok(InterceptedService::new(
        raw_channel(server_url)?,
        interceptor,
    ))
}

/// Ensure we have a cached raw channel for `server_url` and then return it.
#[cfg(any(target_arch = "wasm32", feature = "native-transport"))]
fn raw_channel(server_url: &str) -> Result<RawChannel, String> {
    // First check if the channel is already created, and return if so
    if let Some(cached) = CHANNELS.read_recover().get(server_url) {
        return Ok(cached.clone());
    }

    // If it hasn't been created, we get a write lock to block other readers,
    // which ensures only one channel per server.
    let mut channels = CHANNELS.write_recover();
    if let Some(cached) = channels.get(server_url) {
        return Ok(cached.clone());
    }

    let raw = make_raw_channel(server_url)?;
    channels.insert(server_url.to_string(), raw.clone());
    Ok(raw)
}

#[cfg(target_arch = "wasm32")]
fn make_raw_channel(server_url: &str) -> Result<RawChannel, String> {
    Ok(tonic_web_wasm_client::Client::new(server_url.to_string()))
}

#[cfg(all(not(target_arch = "wasm32"), feature = "native-transport"))]
fn make_raw_channel(server_url: &str) -> Result<RawChannel, String> {
    use std::time::Duration;

    let mut endpoint = tonic::transport::Channel::from_shared(server_url.to_string())
        .map_err(|e| format!("Invalid server url: {e}"))?
        .connect_timeout(Duration::from_secs(10))
        .http2_keep_alive_interval(Duration::from_secs(30))
        .keep_alive_timeout(Duration::from_secs(10))
        .keep_alive_while_idle(true)
        .tcp_keepalive(Some(Duration::from_secs(60)));
    if server_url.starts_with("https://") {
        let tls = tonic::transport::ClientTlsConfig::new().with_webpki_roots();
        endpoint = endpoint
            .tls_config(tls)
            .map_err(|e| format!("TLS config: {e}"))?;
    }
    Ok(endpoint.connect_lazy())
}

#[cfg(all(test, any(target_arch = "wasm32", feature = "native-transport")))]
mod tests {
    use super::*;
    use crate::api::CoreError;
    use crate::query::auth::{AuthToken, ForeignAuthSource};
    use crate::query::event::key::PublicKey;
    use std::sync::Arc;

    struct StaticSource;

    #[async_trait::async_trait]
    impl ForeignAuthSource for StaticSource {
        fn identity(&self) -> String {
            "transport-test".to_string()
        }

        fn public_key(&self) -> PublicKey {
            PublicKey {
                key_type: 1,
                key: vec![1, 2, 3],
            }
        }

        async fn mint(&self, _server_url: String) -> Result<AuthToken, CoreError> {
            Ok(AuthToken {
                token: "token".to_string(),
                expires_at: u64::MAX,
            })
        }
    }

    fn test_auth_source() -> AuthSource {
        let foreign: Arc<dyn ForeignAuthSource> = Arc::new(StaticSource);
        AuthSource::from(foreign)
    }

    fn entries(url: &str) -> usize {
        CHANNELS
            .read_recover()
            .keys()
            .filter(|key| key.as_str() == url)
            .count()
    }

    /// Single test: the channel cache is process-global, parallel tests
    /// would race.
    #[tokio::test]
    async fn caches_one_channel_per_server_url() {
        let https = "https://cache.test";
        let http = "http://cache.test";

        assert!(CHANNELS.read_recover().get(https).is_none());

        // First call builds and caches; next returns the cached
        channel(https, None).await.unwrap();
        assert_eq!(entries(https), 1);
        channel(https, None).await.unwrap();
        assert_eq!(entries(https), 1);

        // http:// and https:// URLs cache as distinct channels; TLS is only
        // configured for the https form.
        channel(http, None).await.unwrap();
        assert_eq!(entries(https), 1);
        assert_eq!(entries(http), 1);

        // Authenticated and unauthenticated calls share the raw channel.
        channel(https, Some(&test_auth_source())).await.unwrap();
        assert_eq!(entries(https), 1);
    }

    #[tokio::test]
    async fn invalid_urls_are_not_cached() {
        let url = "not a url";
        assert!(channel(url, None).await.is_err());
        assert!(CHANNELS.read_recover().get(url).is_none());
    }
}
