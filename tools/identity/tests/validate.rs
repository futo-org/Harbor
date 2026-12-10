//! End-to-end: build an identity chain with the tool, then validate every
//! event against the real `polycentric-core` validator.

use polycentric_common::models::collections::{IDENTITY, PROFILE};
use polycentric_common::models::protos_v2::{
    content::ContentBody, Content, EventBundle, SerializedContent,
};
use polycentric_core::client::PolycentricClient;
use polycentric_identity::{IdentityStore, KeyKind};
use prost::Message;

#[test]
fn generated_identity_chain_validates_against_core() {
    let dir = std::env::temp_dir().join(format!("polyid-validate-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);

    // Build a chain: genesis + rotation + 2 signing, then revoke one signing
    // key. Publish a profile name on top.
    let mut store = IdentityStore::open(&dir).unwrap();
    let identity = store.create_identity().unwrap();
    store.add_key(KeyKind::Rotation).unwrap();
    let signing = store.add_key(KeyKind::Signing).unwrap();
    store.add_key(KeyKind::Signing).unwrap();
    store.revoke_key(&signing.public_hex()).unwrap();
    store.set_profile_name("Test User").unwrap();

    let exported = store.export().unwrap();
    assert_eq!(exported.len(), 6, "genesis + 3 adds + 1 revoke + 1 profile");
    assert_eq!(
        store.encoded_events().unwrap().lines().count(),
        6,
        "the encoded events carry the profile event too"
    );

    // Feed the chain (events + content) into a fresh validator.
    let bundles: Vec<EventBundle> = exported
        .into_iter()
        .map(|e| EventBundle {
            signed_event: Some(e.signed_event),
            serialized_content: Some(SerializedContent {
                content_bytes: e.content,
            }),
            event_proofs: vec![],
            meta: None,
        })
        .collect();
    let mut client = PolycentricClient::new();
    client.copy_bundles(bundles);

    // Every event must validate as part of the identity chain.
    for sequence in 1..=5u64 {
        assert!(
            client
                .find_event_bundle_by_sequence(&identity, IDENTITY, sequence, None)
                .is_some(),
            "identity event at sequence {sequence} failed to validate against polycentric-core"
        );
    }

    // The profile event must validate too, and carry the published name.
    let profiles = client.list_valid_events(&identity, PROFILE).unwrap();
    assert_eq!(profiles.len(), 1, "profile event failed to validate");
    let content_bytes = &profiles[0]
        .serialized_content
        .as_ref()
        .expect("profile content should be stored")
        .content_bytes;
    let decoded = Content::decode(content_bytes.as_slice()).unwrap();
    let Some(ContentBody::ProfileUpdate(update)) = decoded.content_body else {
        panic!("expected a profile update");
    };
    assert_eq!(update.name.as_deref(), Some("Test User"));
    assert_eq!(store.profile().unwrap().unwrap().name.as_deref(), Some("Test User"));

    // The revoked signing key must be gone from the current document, which
    // must also record the revocation.
    let doc = store.current_doc().unwrap();
    let revoked = hex::decode(signing.public_hex()).unwrap();
    assert!(!doc.signing_keys.iter().any(|k| k.key == revoked));
    assert_eq!(doc.revocation_bounds.len(), 1);

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn named_identities_are_kept_apart() {
    use polycentric_identity::{identity_dir, identity_names, open_identity};

    let dir = std::env::temp_dir().join(format!("polyid-named-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);

    let mut created = Vec::new();
    for name in ["default", "server", "moderation"] {
        created.push(open_identity(&dir, name).unwrap().create_identity().unwrap());
    }
    assert_eq!(identity_names(&dir).unwrap(), ["default", "moderation", "server"]);
    assert_eq!(open_identity(&dir, "server").unwrap().identity().unwrap(), created[1]);
    created.dedup();
    assert_eq!(created.len(), 3, "each name has its own identity");

    for name in ["", "..", "a/b"] {
        assert!(identity_dir(&dir, name).is_err());
    }

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn identity_in_the_old_layout_becomes_the_default() {
    use polycentric_identity::{identity_names, open_identity};

    let dir = std::env::temp_dir().join(format!("polyid-migrate-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);

    // The old layout: one identity directly in the storage directory.
    let mut old = IdentityStore::open(&dir).unwrap();
    let identity = old.create_identity().unwrap();
    let signing = old.add_key(KeyKind::Signing).unwrap();

    let store = open_identity(&dir, "default").unwrap();
    assert_eq!(store.identity().unwrap(), identity);
    assert_eq!(store.chain().unwrap().len(), 2);
    assert!(store.private_key(Some(&signing.public_hex())).is_ok());
    assert_eq!(identity_names(&dir).unwrap(), ["default"]);
    for moved in ["identity", "keys", "events"] {
        assert!(!dir.join(moved).exists(), "{moved} was left behind");
    }

    let _ = std::fs::remove_dir_all(&dir);
}
