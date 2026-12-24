//! An actor creating events offline, checked by the core's validation.

use polycentric_sdk::proto::content::ContentBody;
use polycentric_sdk::proto::{
    Content, EventKey, Identity, ListEventsResponse, Report, ReportCategory,
};
use polycentric_sdk::{KeyPair, MemoryEventRepository, PolycentricClient, collections};
use prost::Message;

fn content(body: ContentBody) -> Content {
    Content {
        content_body: Some(body),
    }
}

#[tokio::test]
async fn a_signing_key_extends_its_own_chain() {
    let client = PolycentricClient::new(MemoryEventRepository::default());
    let (rotation, signing) = (KeyPair::from_seed([7; 32]), KeyPair::from_seed([8; 32]));

    // The identity: a genesis document, then the signing key added.
    let mut document = Identity {
        rotation_keys: vec![rotation.public_key()],
        ..Default::default()
    };
    let identity = document.derive_hex_key();
    let admin = client.actor(&identity, rotation, vec![]).await.unwrap();
    for signing_keys in [vec![], vec![signing.public_key()]] {
        document.signing_keys = signing_keys;
        let content = content(ContentBody::Identity(document.clone()));
        let created = admin.create_event(collections::IDENTITY, &content);
        created.await.unwrap();
    }

    let actor = client.actor(&identity, signing, vec![]).await.unwrap();
    let report = |sequence| {
        content(ContentBody::Report(Report {
            event_key: Some(EventKey {
                collection: collections::FEED,
                identity: "someone".into(),
                signed_by: Some(actor.public_key()),
                sequence,
            }),
            category: ReportCategory::Hate as i32,
            additional_info: String::new(),
        }))
    };
    let (one, two) = (report(1), report(2));
    let first = actor.create_event(collections::REPORTS, &one);
    let first = first.await.unwrap();
    let second = actor.create_event(collections::REPORTS, &two);
    let second = second.await.unwrap();

    // Authorized by the identity event that added the key.
    assert_eq!(first.event.identity_sequence, 2);
    assert_eq!(
        (first.event_key.sequence, second.event_key.sequence),
        (1, 2)
    );
    assert_eq!(
        second.event.previous_signature,
        first.signed_event.signature
    );

    let valid = client
        .core
        .list_valid_events(identity, collections::REPORTS);
    let valid = ListEventsResponse::decode(valid.unwrap().as_slice()).unwrap();
    assert_eq!(valid.event_bundles.len(), 2);
}
