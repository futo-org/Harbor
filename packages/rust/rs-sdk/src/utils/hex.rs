//! String keys for content digests.

use polycentric_common::models::protos_v2::ContentDigest;

/// Canonical string of a `ContentDigest`: `{type}_{hex(value)}`.
pub fn to_digest_key(digest: &ContentDigest) -> String {
    format!("{}_{}", digest.r#type, ::hex::encode(&digest.value))
}
