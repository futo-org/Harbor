//! An identity acting with one key pair.

use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use polycentric_common::models::collections;
use polycentric_common::models::protos_v2::content::ContentBody;
use polycentric_common::models::protos_v2::{
    Content, ContentDigest, ContentDigestType, Event, EventKey, ListEventsResponse,
    ListHeadsResponse, PublicKey, SignedEvent, VectorClock,
};
use polycentric_core::api::Query;
use polycentric_core::query::auth::Login;
use polycentric_core::query::client::QueryOpts;
use polycentric_core::query::event::ListEventsArgs;
use polycentric_core::query::event::key::EventKey as CoreEventKey;
use polycentric_core::sync::EventPushIssues;
use prost::Message;
use sha2::{Digest, Sha256};

use crate::Error;
use crate::client::PolycentricClient;
use crate::event_repository::EventRow;
use crate::key_pair::KeyPair;

/// Which way [`PolycentricActor::sync`] moves events.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum SyncStrategy {
    /// Pull the events the servers have and this client lacks.
    Pull,
    /// Push the events this client has and a server lacks.
    Push,
    /// Both.
    Full,
}

/// An event an actor created, with what it was made from.
pub struct CreatedEvent {
    pub signed_event: SignedEvent,
    pub event: Event,
    pub event_key: EventKey,
    pub content_bytes: Vec<u8>,
}

/// What pushing to one server came to.
pub struct ServerPushResult {
    pub server: String,
    /// The events the server rejected or stored without their content.
    /// Empty if it took everything.
    pub event_issues: Vec<EventPushIssues>,
    /// Set if the server could not be reached at all.
    pub error: Option<String>,
}

impl ServerPushResult {
    /// Whether the server now has every event.
    pub fn is_ok(&self) -> bool {
        self.error.is_none() && self.event_issues.is_empty()
    }
}

pub struct PolycentricActor {
    client: Arc<PolycentricClient>,
    login: Login,
    key_pair: KeyPair,
    /// The servers this actor syncs with.
    pub servers: Vec<String>,
}

impl PolycentricActor {
    pub(crate) fn new(
        client: Arc<PolycentricClient>,
        login: Login,
        key_pair: KeyPair,
        servers: Vec<String>,
    ) -> Self {
        Self {
            client,
            login,
            key_pair,
            servers,
        }
    }

    pub fn identity(&self) -> &str {
        &self.login.identity
    }

    pub fn public_key(&self) -> PublicKey {
        self.key_pair.public_key()
    }

    /// Assemble a new event from `content` and what is known locally of this
    /// identity's events.
    pub fn build_event(&self, collection: i32, content: &Content) -> Result<CreatedEvent, Error> {
        let core = &self.client.core;
        let identity = self.identity().to_string();
        let signer = self.public_key();

        let content_bytes = content.encode_to_vec();
        let sequence = core.next_sequence(identity.clone(), collection);
        let identity_sequence = if collection == collections::IDENTITY {
            sequence
        } else {
            self.identity_sequence()?
        };
        let document = match &content.content_body {
            Some(ContentBody::Identity(document)) if collection == collections::IDENTITY => {
                Some(document)
            }
            _ => None,
        };
        let vector_clock = match document {
            // The genesis event: there is no chain for the core to go by yet.
            Some(document) if sequence == 1 => VectorClock {
                sequence: document
                    .deduplicated_keys()
                    .into_iter()
                    .map(|key| u64::from(*key == signer))
                    .collect(),
            },
            _ => {
                let clock = core.build_vector_clock(
                    identity.clone(),
                    collection,
                    identity_sequence,
                    signer.encode_to_vec(),
                    sequence,
                    document.map(|document| document.encode_to_vec()),
                )?;
                VectorClock::decode(clock.as_slice())?
            }
        };

        let event_key = EventKey {
            collection,
            identity: identity.clone(),
            signed_by: Some(signer),
            sequence,
        };
        let event = Event {
            key: Some(event_key.clone()),
            identity_sequence,
            vector_clock: Some(vector_clock),
            previous_signature: core.previous_signature(identity.clone(), collection),
            previous_root: core.previous_root(identity, collection),
            content_digest: Some(ContentDigest {
                r#type: ContentDigestType::Sha256 as i32,
                value: Sha256::digest(&content_bytes).to_vec(),
            }),
            created_at: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
            application: self.client.application.clone(),
        };
        Ok(CreatedEvent {
            signed_event: SignedEvent::default(),
            event,
            event_key,
            content_bytes,
        })
    }

    /// The identity event that authorizes this actor's key: the latest one
    /// it signed, else the head of the identity chain.
    fn identity_sequence(&self) -> Result<u64, Error> {
        let core = &self.client.core;
        let identity = self.identity().to_string();
        if let Some(sequence) =
            core.get_identity_sequence(identity.clone(), self.public_key().encode_to_vec())?
        {
            return Ok(sequence);
        }
        let chain = core.resolve_identity_chain(identity)?;
        ListEventsResponse::decode(chain.as_slice())?
            .event_bundles
            .iter()
            .filter_map(|bundle| {
                let event = Event::decode(bundle.signed_event.as_ref()?.event_bytes.as_slice());
                Some(event.ok()?.key?.sequence)
            })
            .max()
            .ok_or_else(|| Error::NotReady("the identity chain is not known locally".into()))
    }

    /// Serialize and sign `event` with this actor's key.
    pub async fn sign_event(&self, event: &Event) -> Result<SignedEvent, Error> {
        let signed = self
            .client
            .core
            .sign_event(event.encode_to_vec(), Arc::new(self.key_pair.clone()))
            .await?;
        Ok(SignedEvent::decode(signed.as_slice())?)
    }

    /// Store a new event with its content, and mirror it to the core.
    pub async fn commit_event(
        &self,
        signed_event: SignedEvent,
        content_bytes: Vec<u8>,
    ) -> Result<(), Error> {
        self.save_rows(vec![EventRow {
            signed_event,
            content_bytes: Some(content_bytes),
        }])
        .await
    }

    /// Create a new event as this identity: build, sign and commit it.
    /// Does not push it to the servers, [`Self::sync`] does.
    pub async fn create_event(
        &self,
        collection: i32,
        content: &Content,
    ) -> Result<CreatedEvent, Error> {
        let mut created = self.build_event(collection, content)?;
        created.signed_event = self.sign_event(&created.event).await?;
        self.commit_event(created.signed_event.clone(), created.content_bytes.clone())
            .await?;
        Ok(created)
    }

    /// Sync this identity's events with its servers. Fails only if a pull
    /// fails on every server; how each push went is in the result, which is
    /// empty for [`SyncStrategy::Pull`].
    pub async fn sync(&self, strategy: SyncStrategy) -> Result<Vec<ServerPushResult>, Error> {
        if strategy != SyncStrategy::Push {
            self.pull().await?;
        }
        let mut results = Vec::new();
        if strategy != SyncStrategy::Pull {
            for server in &self.servers {
                let pushed = self
                    .client
                    .core
                    .push_local_events(server.clone(), self.login.clone(), true)
                    .await;
                results.push(match pushed {
                    Ok(result) => ServerPushResult {
                        server: server.clone(),
                        event_issues: result.map(|r| r.event_issues).unwrap_or_default(),
                        error: None,
                    },
                    Err(err) => ServerPushResult {
                        server: server.clone(),
                        event_issues: Vec::new(),
                        error: Some(err.to_string()),
                    },
                });
            }
        }
        Ok(results)
    }

    /// Pull the events of this identity past the ones held locally, a page
    /// at a time. Returns how many were new.
    async fn pull(&self) -> Result<usize, Error> {
        let core = &self.client.core;
        let identity = self.identity().to_string();
        let mut pulled = 0;
        loop {
            let local_heads = core.local_heads(identity.clone());
            let heads = ListHeadsResponse::decode(local_heads.as_slice())?;
            let query = Query::ListEvents(ListEventsArgs {
                size: None,
                identity: identity.clone(),
                collection: None,
                signed_by: None,
                sequence_gt: None,
                sequence_lt: None,
                heads: Some(
                    heads
                        .heads
                        .into_iter()
                        .filter_map(CoreEventKey::from_proto)
                        .collect(),
                ),
            });
            let opts = QueryOpts {
                servers: self.servers.clone(),
                auth_as: Some(self.login.clone()),
                ..Default::default()
            };
            let Some(response) = core.await_query(query, None, opts).await? else {
                return Ok(pulled);
            };
            let rows: Vec<EventRow> = ListEventsResponse::decode(response.as_slice())?
                .event_bundles
                .into_iter()
                .filter_map(|bundle| {
                    let signed_event = bundle.signed_event?;
                    let event = Event::decode(signed_event.event_bytes.as_slice()).ok()?;
                    // Only this identity's events are kept.
                    (event.key?.identity == identity).then_some(EventRow {
                        signed_event,
                        content_bytes: bundle.serialized_content.map(|c| c.content_bytes),
                    })
                })
                .collect();
            if rows.is_empty() {
                return Ok(pulled);
            }
            let count = rows.len();
            self.save_rows(rows).await?;
            // Nothing got past the heads we asked from: these events are
            // already held, or the core does not accept them.
            if core.local_heads(identity.clone()) == local_heads {
                return Ok(pulled);
            }
            pulled += count;
        }
    }

    async fn save_rows(&self, rows: Vec<EventRow>) -> Result<(), Error> {
        for row in &rows {
            let stored = self
                .client
                .events
                .insert(self.identity(), row.clone())
                .await;
            stored.map_err(Error::Storage)?;
        }
        self.client.copy_rows(&rows)
    }
}
