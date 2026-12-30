//! The server's own identity, read from a file of its exported events.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use ed25519_dalek::{Signer, SigningKey};
use polycentric_common::models::identity::{IdentityCandidate, resolve_chain};
use prost::Message;
use sha2::{Digest, Sha256};

use crate::service::context::ServiceContext;
use crate::service::events::rpc::put_events;
use crate::service::proto::content::ContentBody;
use crate::service::proto::{
    Content, ContentDigest, ContentDigestType, Event, EventBundle, EventKey,
    Identity, KeyType, PublicKey, PutEventsRequest, SerializedContent,
    SignedEvent, VectorClock,
};

/// The identity a server acts as.
///
/// Its rotation keys stay with the server's admin. The server only gets a
/// signing key, and the identity's signed events to prove that key is one of
/// the identity's.
pub struct ServerIdentity {
    /// Hex identity string.
    pub identity: String,
    /// The exported events: the identity chain, and the identity's profile.
    events: Vec<EventBundle>,
    /// The identity's current document, and the sequence of the identity
    /// event holding it. Events the server signs reference that sequence.
    pub document: Identity,
    identity_sequence: u64,
    /// Signs the server's events (`HARBOR_SERVER_SIGNING_KEY`, a hex-encoded
    /// 32-byte ed25519 seed).
    pub signing_key: SigningKey,
}

impl ServerIdentity {
    /// Read the events at `events_path` (`HARBOR_SERVER_IDENTITY_EVENTS_PATH`).
    /// `None` when neither value is set.
    pub fn load(
        events_path: Option<String>,
        signing_key: Option<String>,
    ) -> Result<Option<ServerIdentity>, String> {
        let (path, seed) = match (events_path, signing_key) {
            (None, None) => return Ok(None),
            (Some(path), Some(seed)) => (path, seed),
            _ => return Err("HARBOR_SERVER_IDENTITY_EVENTS_PATH and HARBOR_SERVER_SIGNING_KEY must be set together".into()),
        };
        let seed: [u8; 32] = hex::decode(seed)
            .ok()
            .and_then(|seed| seed.try_into().ok())
            .ok_or(
                "HARBOR_SERVER_SIGNING_KEY must be a hex-encoded 32-byte seed",
            )?;
        let events = std::fs::read_to_string(&path)
            .map_err(|err| format!("reading identity events {path}: {err}"))?;
        Self::from_events(&events, SigningKey::from_bytes(&seed))
            .map(Some)
            .map_err(|err| format!("identity events {path}: {err}"))
    }

    /// The file holds the identity's events in order, one base64
    /// `EventBundle` per line.
    fn from_events(
        exported: &str,
        signing_key: SigningKey,
    ) -> Result<ServerIdentity, &'static str> {
        let events = exported
            .lines()
            .filter(|line| !line.trim().is_empty())
            .map(|line| {
                let bytes = STANDARD.decode(line.trim()).ok()?;
                let bundle = EventBundle::decode(bytes.as_slice()).ok()?;
                bundle.signed_event.as_ref()?;
                bundle.serialized_content.as_ref()?;
                Some(bundle)
            })
            .collect::<Option<Vec<_>>>()
            .ok_or("not a list of base64 event bundles")?;
        let identity = events
            .first()
            .and_then(|bundle| {
                let signed = bundle.signed_event.as_ref()?;
                Event::decode(signed.event_bytes.as_slice()).ok()?.key
            })
            .ok_or("holds no events")?
            .identity;

        // Events outside the identity chain are skipped here.
        let candidates = events.iter().filter_map(|bundle| {
            let signed = bundle.signed_event.as_ref()?;
            Some(IdentityCandidate {
                event_bytes: &signed.event_bytes,
                content_bytes: &bundle
                    .serialized_content
                    .as_ref()?
                    .content_bytes,
                signature: &signed.signature,
            })
        });
        let public_key = PublicKey {
            key_type: KeyType::Ed25519 as i32,
            key: signing_key.verifying_key().to_bytes().to_vec(),
        };
        let (document, identity_sequence) =
            resolve_chain(&identity, candidates)
                .and_then(|chain| {
                    let latest = chain.latest_event()?;
                    Some((latest.document.clone(), latest.sequence))
                })
                .ok_or("holds no valid identity chain")?;
        if !document.authorizes_signer(&public_key) {
            return Err("does not authorize HARBOR_SERVER_SIGNING_KEY");
        }
        Ok(ServerIdentity {
            identity,
            events,
            document,
            identity_sequence,
            signing_key,
        })
    }

    /// The public half of the signing key.
    pub fn public_key(&self) -> PublicKey {
        PublicKey {
            key_type: KeyType::Ed25519 as i32,
            key: self.signing_key.verifying_key().to_bytes().to_vec(),
        }
    }

    /// Sign a new event of this identity carrying `content`, at `position`
    /// in `collection`.
    pub fn sign_event(
        &self,
        collection: i32,
        content: ContentBody,
        position: ChainPosition,
        created_at: u64,
    ) -> EventBundle {
        let content_bytes = Content {
            content_body: Some(content),
        }
        .encode_to_vec();
        let event_bytes = Event {
            key: Some(EventKey {
                collection,
                identity: self.identity.clone(),
                signed_by: Some(self.public_key()),
                sequence: position.sequence,
            }),
            identity_sequence: self.identity_sequence,
            vector_clock: Some(VectorClock {
                sequence: position.vector_clock,
            }),
            previous_signature: position.previous_signature,
            previous_root: position.previous_root,
            content_digest: Some(ContentDigest {
                r#type: ContentDigestType::Sha256 as i32,
                value: Sha256::digest(&content_bytes).to_vec(),
            }),
            created_at,
            application: None,
        }
        .encode_to_vec();
        EventBundle {
            signed_event: Some(SignedEvent {
                signature: self
                    .signing_key
                    .sign(&event_bytes)
                    .to_bytes()
                    .to_vec(),
                event_bytes,
            }),
            serialized_content: Some(SerializedContent { content_bytes }),
            ..Default::default()
        }
    }

    /// Store the exported events on this server, like any client
    /// publishing its identity would. Events it has already are skipped.
    pub async fn import(&self, ctx: &ServiceContext) -> Result<(), String> {
        let request = PutEventsRequest {
            event_bundles: self.events.clone(),
        };
        let ctx = ctx.internal_rw().await.map_err(|err| err.to_string())?;
        let response = put_events::handle(ctx, request)
            .await
            .map_err(|err| err.to_string())?;
        match response.errors.first().or(response.warnings.first()) {
            Some(err) => Err(format!(
                "event {} rejected: {}",
                err.event_bundle_index, err.message
            )),
            None => Ok(()),
        }
    }
}

/// Where a new event goes in the signing key's chain for a collection.
pub struct ChainPosition {
    /// One past the signing key's last sequence in the collection.
    pub sequence: u64,
    /// An entry per key of the identity document, in its deduplicated
    /// order: `sequence` for the signing key, and for every other key its
    /// last sequence in the collection.
    pub vector_clock: Vec<u64>,
    /// Signature of the signing key's previous event in the collection.
    pub previous_signature: Vec<u8>,
    /// Merkle root over the signing key's earlier signatures in the
    /// collection.
    pub previous_root: Vec<u8>,
}

#[cfg(test)]
mod tests {
    use polycentric_common::models::collections;
    use polycentric_common::models::validate::Validate;

    use super::*;
    use crate::service::proto::Labels;

    // A throwaway identity made with `polycentric-identity`, with a profile
    // name: its `export-events`, and the seed of its signing key.
    const IDENTITY: &str =
        "0c04561d03b4ab9f6dba454372e0621ea83468972cfa509fdb8e54d0ce244ce8";
    const EVENTS: &str = "\
CucBCkAu74BybUvIhZx0r8sK4eBLsfgbIkhKAP24FLnEbqPy4a1lcMKxoF5gK7rwWCKC/XTS5c++Cczb0PVRkPcwrzkFEqIBCmwIARJAMGMwNDU2MWQwM2I0YWI5ZjZkYmE0NTQzNzJlMDYyMWVhODM0Njg5NzJjZmE1MDlmZGI4ZTU0ZDBjZTI0NGNlOBokCAESIJazW47Mw3H9HVzFE/VYfXQG+/aOL9Xd+LIPnWiFXt1xIAEQARoDCgEBMiQIARIgI04wsUpDk6di9P0dBKKCQen1rGWeNddLe2B9O0a1CZo4n+iShaY0EioKKEImCiQIARIglrNbjszDcf0dXMUT9Vh9dAb79o4v1d34sg+daIVe3XE=
CswCCkDTdeq7wDTlW4cWxPHr/5W9tVD6z51kHfqobYj1BdivyZFse/Fsj2kRdju2hYm3ZU3BoAAmYXPqRKo+HCVEiysAEocCCmwIARJAMGMwNDU2MWQwM2I0YWI5ZjZkYmE0NTQzNzJlMDYyMWVhODM0Njg5NzJjZmE1MDlmZGI4ZTU0ZDBjZTI0NGNlOBokCAESIJazW47Mw3H9HVzFE/VYfXQG+/aOL9Xd+LIPnWiFXt1xIAIQARoECgICACJALu+Acm1LyIWcdK/LCuHgS7H4GyJISgD9uBS5xG6j8uGtZXDCsaBeYCu68Fgigv100uXPvgnM29D1UZD3MK85BTIkCAESIOnSwzL6sGJei+F/bdnMNWP0nYuO4prjVNVfTvXZHYdeOLnpkoWmNEIge0AjcDVJJvlqMMnqtOcAINHdgFBLP6uIThhwvrpqjPcSUApOQkwKJAgBEiCWs1uOzMNx/R1cxRP1WH10Bvv2ji/V3fiyD51ohV7dcRIkCAESIOtf7r6iOihZriGtcuc3P2hTZ5hk1bcrz3b1Gr1weGh4
CugBCkAlLh6QDHeUguwmM2NRY0LkK18u7QKkQecu0NKE6nE/GBqzgwHCi+lvjJ3FzNzsXN93bg6PjD9ofEUryLHAMeMBEqMBCmwIAxJAMGMwNDU2MWQwM2I0YWI5ZjZkYmE0NTQzNzJlMDYyMWVhODM0Njg5NzJjZmE1MDlmZGI4ZTU0ZDBjZTI0NGNlOBokCAESIJazW47Mw3H9HVzFE/VYfXQG+/aOL9Xd+LIPnWiFXt1xIAEQAhoECgIBADIkCAESIE1aED2v3oKnSzX+ZwXhV85JNBrqph9E10rfiH/lH8haOMbqkoWmNBIRCg86DQoLVGVzdCBzZXJ2ZXI=
";
    const SIGNING_KEY: &str =
        "14f43cd79440a6fe82f96d1a67eead82be4f7af5dafeaf743be51157c50e5c8f";

    fn key(seed: &str) -> SigningKey {
        SigningKey::from_bytes(&hex::decode(seed).unwrap().try_into().unwrap())
    }

    #[test]
    fn reads_the_identity_from_its_events() {
        let server =
            ServerIdentity::from_events(EVENTS, key(SIGNING_KEY)).unwrap();
        assert_eq!(server.identity, IDENTITY);
        // Two identity events, and the profile to import with them.
        assert_eq!(server.events.len(), 3);
    }

    #[test]
    fn signs_events_with_the_signing_key() {
        let server =
            ServerIdentity::from_events(EVENTS, key(SIGNING_KEY)).unwrap();
        let target = EventKey {
            collection: collections::PROFILE,
            identity: "a".repeat(64),
            signed_by: Some(server.public_key()),
            sequence: 3,
        };
        let labels = ContentBody::Labels(Labels {
            event_key: Some(target),
            label_values: vec!["hate".into()],
        });
        let position = ChainPosition {
            sequence: 2,
            vector_clock: vec![0, 2],
            previous_signature: vec![1; 64],
            previous_root: vec![2; 32],
        };
        let bundle =
            server.sign_event(collections::LABELS, labels, position, 5);

        let signed = bundle.signed_event.unwrap();
        assert!(
            server
                .public_key()
                .sig_matches(&signed.signature, &signed.event_bytes)
        );
        let event = Event::decode(signed.event_bytes.as_slice()).unwrap();
        let mut problems = Vec::new();
        event.validate_check(&mut problems, |err| err.to_string());
        assert_eq!(problems, Vec::<String>::new());
        // The second identity event is the one adding the signing key.
        assert_eq!(event.identity_sequence, 2);
        let key = event.key.unwrap();
        assert_eq!((key.identity, key.sequence), (server.identity, 2));
        event
            .content_digest
            .unwrap()
            .verify_against(&bundle.serialized_content.unwrap().content_bytes)
            .unwrap();
    }

    #[test]
    fn rejects_events_that_do_not_authorize_the_key() {
        let other = key(&"07".repeat(32));
        assert!(ServerIdentity::from_events(EVENTS, other).is_err());
        // The genesis event alone has no signing key yet.
        let genesis = EVENTS.lines().next().unwrap();
        assert!(
            ServerIdentity::from_events(genesis, key(SIGNING_KEY)).is_err()
        );
        assert!(ServerIdentity::from_events("", key(SIGNING_KEY)).is_err());
        assert!(ServerIdentity::from_events("?", key(SIGNING_KEY)).is_err());
    }

    #[test]
    fn needs_the_events_and_the_key_together() {
        assert!(ServerIdentity::load(None, None).unwrap().is_none());
        assert!(ServerIdentity::load(Some("events".into()), None).is_err());
        assert!(ServerIdentity::load(None, Some(SIGNING_KEY.into())).is_err());
    }
}
