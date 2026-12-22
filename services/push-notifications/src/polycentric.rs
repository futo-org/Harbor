//! Read-only client for fetching identity data from polycentric servers,
//! on the SDK. The notifications service only consumes events (it never
//! publishes), so this holds no signing key or chain state, just the set of
//! servers to query.

use std::sync::Arc;

use polycentric_sdk::MemoryEventRepository;
use polycentric_sdk::collections;
use polycentric_sdk::proto::{ContentDigest, ImageSet, PublicKey, content::ContentBody};
use tracing::warn;

/// Summary of an identity's latest PROFILE event.
#[derive(Default)]
pub struct ProfileSummary {
    /// Non-empty display name, if set.
    pub name: Option<String>,
    /// Blob digest of the avatar's largest image variant, if set.
    pub avatar: Option<ContentDigest>,
}

/// Client for querying polycentric servers for identity/profile data.
pub struct PolycentricClient {
    client: Arc<polycentric_sdk::PolycentricClient>,
    /// gRPC server URLs to query.
    servers: Vec<String>,
}

impl PolycentricClient {
    /// Build a client that queries the given gRPC server URLs.
    pub fn new(servers: Vec<String>) -> Self {
        Self {
            client: polycentric_sdk::PolycentricClient::new(MemoryEventRepository::default()),
            servers,
        }
    }

    /// Summarize `identity`'s latest PROFILE event into a display name and
    /// avatar reference (both live in the same `ProfileUpdate`, so one query
    /// yields both). An empty summary when no server has a profile.
    pub async fn profile(&self, identity: &str) -> ProfileSummary {
        let latest = self
            .client
            .latest_content(identity, collections::PROFILE, &self.servers)
            .await;
        match latest.map(|content| content.and_then(|content| content.content_body)) {
            Ok(Some(ContentBody::ProfileUpdate(profile))) => ProfileSummary {
                name: profile.name.filter(|s| !s.is_empty()),
                avatar: profile.avatar.and_then(|set| largest_avatar_digest(&set)),
            },
            Ok(_) => ProfileSummary::default(),
            Err(e) => {
                warn!("profile: {e}");
                ProfileSummary::default()
            }
        }
    }

    /// The CDN base URL reported by `ServerService.GetInfo`, used to build
    /// public blob/image URLs (e.g. avatars). Queries each server in turn and
    /// returns the first non-empty `cdn_url`; `None` when none reports one.
    pub async fn cdn_url(&self) -> Option<String> {
        for server in &self.servers {
            match self.client.server_info(server).await {
                Ok(Some(info)) if !info.cdn_url.is_empty() => return Some(info.cdn_url),
                Ok(_) => continue,
                Err(e) => warn!("cdn_url [{server}]: {e}"),
            }
        }
        None
    }

    /// The authorized signing keys for `identity`, taken from the
    /// `signing_keys` and `rotation_keys` of its latest IDENTITY event. An
    /// empty vec when none is found (the caller then has no keys to resolve
    /// tokens for).
    pub async fn authorized_keys(&self, identity: &str) -> Vec<PublicKey> {
        // TODO filter out revoked keys
        let latest = self
            .client
            .latest_content(identity, collections::IDENTITY, &self.servers)
            .await;
        match latest.map(|content| content.and_then(|content| content.content_body)) {
            Ok(Some(ContentBody::Identity(id))) => [id.signing_keys, id.rotation_keys].concat(),
            Ok(_) => Vec::new(),
            Err(e) => {
                warn!("authorized_keys: {e}");
                Vec::new()
            }
        }
    }
}

/// The blob digest of the largest image variant in an `ImageSet`. Android
/// stretches it across the expanded notification, so small ones blur.
fn largest_avatar_digest(set: &ImageSet) -> Option<ContentDigest> {
    set.images
        .iter()
        .max_by_key(|img| i64::from(img.width) * i64::from(img.height))
        .and_then(|img| img.blob.as_ref())
        .and_then(|blob| blob.digest.clone())
}
