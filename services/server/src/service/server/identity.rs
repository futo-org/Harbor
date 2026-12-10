//! The server's own identity, read from a file of its exported events.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use ed25519_dalek::SigningKey;
use polycentric_common::models::identity::{IdentityCandidate, resolve_chain};
use prost::Message;

use crate::service::context::ServiceContext;
use crate::service::events::rpc::put_events;
use crate::service::proto::{
    Event, EventBundle, KeyType, PublicKey, PutEventsRequest,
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
        let authorized = resolve_chain(&identity, candidates)
            .and_then(|chain| {
                Some(chain.latest_state()?.authorizes_signer(&public_key))
            })
            .ok_or("holds no valid identity chain")?;
        if !authorized {
            return Err("does not authorize HARBOR_SERVER_SIGNING_KEY");
        }
        Ok(ServerIdentity {
            identity,
            events,
            signing_key,
        })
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

#[cfg(test)]
mod tests {
    use super::*;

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
