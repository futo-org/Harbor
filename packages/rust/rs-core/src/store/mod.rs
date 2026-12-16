pub mod content_store;
pub mod event_proofs_store;
pub mod event_store;
pub mod identity_store;
pub mod keys;
pub mod label_store;
pub mod merkle_tree_store;
pub mod meta_store;
pub mod pairing_store;
pub mod verifications_store;

use polycentric_common::models::protos_v2::ContentDigest;

/// Content digest as a stable map key: (digest type, hash bytes).
pub(crate) type DigestKey = (i32, Vec<u8>);

pub(crate) fn digest_key(digest: &ContentDigest) -> DigestKey {
    (digest.r#type, digest.value.clone())
}
