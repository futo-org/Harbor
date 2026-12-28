//! Identity documents, fetched from polycentric servers and cached.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use polycentric_sdk::proto::{Identity, PublicKey, content::ContentBody};
use polycentric_sdk::{MemoryEventRepository, PolycentricClient, collections};

const CACHE_TTL: Duration = Duration::from_secs(5 * 60);

pub struct PolycentricIdentities {
    client: Arc<PolycentricClient>,
    servers: Vec<String>,
    cache: Mutex<HashMap<String, (Instant, Identity)>>,
}

impl PolycentricIdentities {
    pub fn new(servers: Vec<String>) -> Self {
        Self {
            client: PolycentricClient::new(MemoryEventRepository::default()),
            servers,
            cache: Mutex::new(HashMap::new()),
        }
    }

    /// Whether `signer` may act for `identity`.
    pub async fn authorizes(&self, identity: &str, signer: &PublicKey) -> Result<bool, String> {
        Ok(self
            .identity(identity)
            .await?
            .is_some_and(|document| document.authorizes_signer(signer)))
    }

    async fn identity(&self, identity: &str) -> Result<Option<Identity>, String> {
        if let Some(document) = self.cached(identity) {
            return Ok(Some(document));
        }
        let latest = self
            .client
            .latest_content(identity, collections::IDENTITY, &self.servers)
            .await
            .map_err(|e| e.to_string())?;
        let Some(ContentBody::Identity(document)) = latest.and_then(|c| c.content_body) else {
            return Ok(None);
        };
        let entry = (Instant::now(), document.clone());
        self.lock().insert(identity.to_string(), entry);
        Ok(Some(document))
    }

    fn cached(&self, identity: &str) -> Option<Identity> {
        let cache = self.lock();
        let (fetched, document) = cache.get(identity)?;
        (fetched.elapsed() < CACHE_TTL).then(|| document.clone())
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<String, (Instant, Identity)>> {
        self.cache.lock().unwrap_or_else(|e| e.into_inner())
    }
}
