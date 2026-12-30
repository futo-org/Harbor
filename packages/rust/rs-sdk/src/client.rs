//! The client: the Rust core plus event storage.

use std::sync::Arc;

use polycentric_common::models::protos_v2::event_sync_service_client::EventSyncServiceClient;
use polycentric_common::models::protos_v2::server_service_client::ServerServiceClient;
use polycentric_common::models::protos_v2::{
    Application, Content, ContentDigest, Event, EventBundle, GetServerInfoRequest,
    ListEventsFilters, ListEventsRequest, ServerInfo,
};
use polycentric_core::api::{ContentEntry, CoreError, PolycentricCore};
use polycentric_core::query::auth::Login;
use polycentric_core::query::channel;
use prost::Message;

use crate::Error;
use crate::actor::PolycentricActor;
use crate::event_repository::{EventRepository, EventRow};
use crate::key_pair::{KeyPair, Minter};

pub struct PolycentricClient {
    /// The Rust core. It holds a copy of every stored event in memory.
    pub core: Arc<PolycentricCore>,
    pub(crate) events: Box<dyn EventRepository>,
    /// Stamped on the events actors create. `None` leaves it out.
    pub application: Option<Application>,
}

impl PolycentricClient {
    pub fn new(events: impl EventRepository + 'static) -> Arc<Self> {
        Self::with_application(events, None)
    }

    pub fn with_application(
        events: impl EventRepository + 'static,
        application: Option<Application>,
    ) -> Arc<Self> {
        Arc::new(Self {
            core: PolycentricCore::new(),
            events: Box::new(events),
            application,
        })
    }

    /// Act as `identity` with `key_pair`, on `servers`. Loads the events
    /// stored for the identity into the core.
    pub async fn actor(
        self: &Arc<Self>,
        identity: impl Into<String>,
        key_pair: KeyPair,
        servers: Vec<String>,
    ) -> Result<PolycentricActor, Error> {
        let identity = identity.into();
        let login = Login {
            identity: identity.clone(),
            public_key: key_pair.public_key().into(),
        };
        self.core.register_minter(
            login.clone(),
            Arc::new(Minter {
                identity: identity.clone(),
                key_pair: key_pair.clone(),
            }),
        );
        let stored = self.events.get_all(&identity).await;
        self.copy_rows(&stored.map_err(Error::Storage)?)?;
        Ok(PolycentricActor::new(
            self.clone(),
            login,
            key_pair,
            servers,
        ))
    }

    /// The events of `identity` in `collection`, from the first of
    /// `servers` that has any. Fails only if every server does. Nothing is
    /// kept: reading other identities does not grow the client.
    pub async fn list_events(
        &self,
        identity: &str,
        collection: i32,
        servers: &[String],
    ) -> Result<Vec<EventBundle>, Error> {
        let request = ListEventsRequest {
            filters: Some(ListEventsFilters {
                collection: Some(collection),
                identity: identity.to_string(),
                ..Default::default()
            }),
            size: None,
            page_params: None,
        };
        let mut failures = Vec::new();
        for server in servers {
            let listed = async {
                let mut client = EventSyncServiceClient::new(channel(server, None).await?);
                let response = client.list_events(request.clone()).await;
                response.map_err(|err| format!("list_events: {err}"))
            };
            match listed.await {
                Ok(response) => {
                    let bundles = response.into_inner().event_bundles;
                    if !bundles.is_empty() {
                        return Ok(bundles);
                    }
                }
                Err(err) => failures.push(format!("{server}: {err}")),
            }
        }
        if failures.len() == servers.len() && !servers.is_empty() {
            return Err(CoreError::Network(failures.join("; ")).into());
        }
        Ok(Vec::new())
    }

    /// The content of the latest event of `identity` in `collection`.
    pub async fn latest_content(
        &self,
        identity: &str,
        collection: i32,
        servers: &[String],
    ) -> Result<Option<Content>, Error> {
        let bundles = self.list_events(identity, collection, servers).await?;
        Ok(latest_content(bundles))
    }

    /// What `server` says of itself.
    pub async fn server_info(&self, server: &str) -> Result<Option<ServerInfo>, Error> {
        let channel = channel(server, None).await.map_err(CoreError::Network)?;
        let response = ServerServiceClient::new(channel)
            .get_info(GetServerInfoRequest {})
            .await
            .map_err(|err| CoreError::Network(format!("get_info: {err}")))?;
        Ok(response.into_inner().server_info)
    }

    /// Copy events and their content to the core.
    pub(crate) fn copy_rows(&self, rows: &[EventRow]) -> Result<(), Error> {
        let mut events = Vec::with_capacity(rows.len());
        let mut contents = Vec::new();
        for row in rows {
            let event = Event::decode(row.signed_event.event_bytes.as_slice())?;
            events.push(row.signed_event.encode_to_vec());
            if let (Some(digest), Some(content)) = (event.content_digest, &row.content_bytes) {
                contents.push(ContentEntry {
                    digest_bytes: ContentDigest::encode_to_vec(&digest),
                    content_bytes: content.clone(),
                });
            }
        }
        // Content first, so events are validated with it at hand.
        self.core.copy_contents(contents)?;
        self.core.copy_events(events)?;
        Ok(())
    }
}

/// The content of the highest-sequence event among `bundles`, the first of
/// them on a tie. Bundles whose content does not decode are passed over.
fn latest_content(bundles: Vec<EventBundle>) -> Option<Content> {
    let mut latest: Option<(u64, Content)> = None;
    for bundle in bundles {
        let Some(content) = bundle.serialized_content else {
            continue;
        };
        let Ok(content) = Content::decode(content.content_bytes.as_slice()) else {
            continue;
        };
        let event = bundle.signed_event.map(|signed| signed.event_bytes);
        let event = event.and_then(|bytes| Event::decode(bytes.as_slice()).ok());
        let sequence = event
            .and_then(|event| event.key)
            .map_or(0, |key| key.sequence);
        if latest.as_ref().is_none_or(|(held, _)| sequence > *held) {
            latest = Some((sequence, content));
        }
    }
    latest.map(|(_, content)| content)
}

#[cfg(test)]
mod tests {
    use polycentric_common::models::protos_v2::content::ContentBody;
    use polycentric_common::models::protos_v2::{
        EventKey, ProfileUpdate, SerializedContent, SignedEvent,
    };

    use super::*;

    fn bundle(sequence: Option<u64>, name: &str) -> EventBundle {
        let content = Content {
            content_body: Some(ContentBody::ProfileUpdate(ProfileUpdate {
                name: Some(name.to_string()),
                ..Default::default()
            })),
        };
        let event = |sequence| Event {
            key: Some(EventKey {
                sequence,
                ..Default::default()
            }),
            ..Default::default()
        };
        EventBundle {
            signed_event: sequence.map(|sequence| SignedEvent {
                event_bytes: event(sequence).encode_to_vec(),
                ..Default::default()
            }),
            serialized_content: Some(SerializedContent {
                content_bytes: content.encode_to_vec(),
            }),
            ..Default::default()
        }
    }

    fn name_of(content: Option<Content>) -> Option<String> {
        match content?.content_body? {
            ContentBody::ProfileUpdate(profile) => profile.name,
            _ => None,
        }
    }

    #[test]
    fn latest_content_is_the_highest_sequence() {
        let bundles = vec![
            bundle(Some(2), "old"),
            bundle(Some(5), "new"),
            bundle(Some(3), "mid"),
        ];
        assert_eq!(name_of(latest_content(bundles)).as_deref(), Some("new"));
    }

    #[test]
    fn latest_content_takes_the_first_on_a_tie_and_skips_what_does_not_decode() {
        let mut broken = bundle(Some(9), "broken");
        broken.serialized_content.as_mut().unwrap().content_bytes = vec![0xff, 0xff];
        let bundles = vec![broken, bundle(None, "first"), bundle(None, "second")];
        assert_eq!(name_of(latest_content(bundles)).as_deref(), Some("first"));
        assert!(latest_content(vec![]).is_none());
    }
}
