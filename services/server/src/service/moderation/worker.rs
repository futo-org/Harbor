//! Moderation worker.
//!
//! Consumes the `events` topic and accepts the reports of this server's
//! moderators: the server labels the reported event with its own identity,
//! and the reports on it are resolved.

use std::sync::Arc;

use ::entity::event;
use common_kafka::{BorrowedMessage, Message};
use polycentric_common::merkle::MerkleTree;
use polycentric_common::models::collections;
use polycentric_common::models::moderation_label::ModerationLabel;
use prost::Message as _;
use sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use tokio::sync::Mutex;

use crate::config;
use crate::db::{AdvisoryLock, Connection};
use crate::service::context::ServiceContext;
use crate::service::events::TargetEventKey;
use crate::service::events::rpc::put_events;
use crate::service::feeds::repository::Query as FeedsRepository;
use crate::service::identity::repository::Query as IdentityRepository;
use crate::service::moderation::repository::Mutation;
use crate::service::proto::content::ContentBody;
use crate::service::proto::{
    Content, Event, EventBundle, EventKey, Labels, PublicKey, PutEventsRequest,
    Report, ReportStatus,
};
use crate::service::server::identity::{ChainPosition, ServerIdentity};
use crate::workers::{MessageHandler, Outcome, WorkerError, run_consumer};

pub struct ModerationWorker {
    ctx: Arc<ServiceContext>,
    /// The server's label events read so far. Only this worker signs them,
    /// so each label reads just the ones added since.
    chain: Mutex<LabelChain>,
}

/// The signing key's events in the labels collection, in sequence order.
#[derive(Default)]
struct LabelChain {
    last_sequence: i64,
    last_signature: Vec<u8>,
    /// Over the signatures, for the next event's `previous_root`.
    tree: MerkleTree,
}

impl ModerationWorker {
    pub const NAME: &'static str = "server-moderation-worker";

    pub fn new(ctx: Arc<ServiceContext>) -> Self {
        Self {
            ctx,
            chain: Mutex::default(),
        }
    }

    pub async fn run(self) -> Result<(), WorkerError> {
        tracing::info!(worker = Self::NAME, topic = "events", "consuming");
        run_consumer(Self::NAME, &["events"], self).await
    }

    /// Process a single kafka message's payload.
    /// Returns `Ok(())` as long as we should commit past the message.
    async fn process(&self, payload: &[u8]) -> Result<(), WorkerError> {
        let Some((moderator, report)) = report_from(payload) else {
            return Ok(());
        };
        let Some(label) =
            ModerationLabel::from_report_category(report.category)
        else {
            return Ok(());
        };
        let Some(reported) = report.event_key else {
            return Ok(());
        };
        let Some(server) = config::get().identity.as_ref() else {
            tracing::debug!("no server identity to label reports with");
            return Ok(());
        };

        let mut ctx = self.ctx.worker_rw().await?;
        let trusted = config::get().trusted_moderator.as_deref();
        if trusted != Some(moderator.as_str())
            && !IdentityRepository::is_moderator(&mut ctx.db, &moderator)
                .await?
        {
            return Ok(());
        }

        // A report on an identity labels its latest profile.
        let target = if reported.collection == collections::IDENTITY {
            let profiles =
                FeedsRepository::list_latest_profiles_for_identities(
                    &mut ctx.db,
                    vec![reported.identity.clone()],
                )
                .await?;
            let Some((profile, _)) = profiles.first() else {
                tracing::info!(
                    identity = reported.identity,
                    "identity has no profile to label"
                );
                return Ok(());
            };
            proto_key(&TargetEventKey::of(profile))
        } else {
            reported.clone()
        };
        let Some(target_key) = to_target_key(&target) else {
            return Ok(());
        };

        // Replicas of this worker must not sign the same sequence twice.
        let mut tx = ctx.db.begin().await?;
        AdvisoryLock::server_events().lock(&mut tx).await?;
        if !has_label(&mut tx, server, &target_key, label).await? {
            let position = self.next_position(&mut tx, server).await?;
            let labels = ContentBody::Labels(Labels {
                event_key: Some(target.clone()),
                label_values: vec![label.value().to_string()],
            });
            let created_at = chrono::Utc::now().timestamp_millis() as u64;
            let event_bundles = vec![server.sign_event(
                collections::LABELS,
                labels,
                position,
                created_at,
            )];
            let response = put_events::handle(
                self.ctx.internal_rw().await?,
                PutEventsRequest { event_bundles },
            )
            .await?;
            if let Some(err) =
                response.errors.first().or(response.warnings.first())
            {
                return Err(
                    format!("labels event rejected: {}", err.message).into()
                );
            }
            tracing::info!(?target, label = label.value(), "label applied");
        }
        tx.commit().await?;

        if let Some(reported_key) = to_target_key(&reported) {
            Mutation::set_status_on_target(
                &mut ctx.db,
                &reported_key,
                ReportStatus::Resolved,
                &moderator,
            )
            .await?;
        }
        Ok(())
    }

    /// Where the server's next labels event goes, from the events stored
    /// here.
    async fn next_position<C: Connection>(
        &self,
        db: &mut C,
        server: &ServerIdentity,
    ) -> Result<ChainPosition, WorkerError> {
        let signer = server.public_key();
        let mut chain = self.chain.lock().await;

        let added: Vec<(i64, Vec<u8>)> = signed_by(server, &signer)
            .filter(event::Column::Sequence.gt(chain.last_sequence))
            .order_by_asc(event::Column::Sequence)
            .select_only()
            .columns([event::Column::Sequence, event::Column::Signature])
            .into_tuple()
            .all(db)
            .await?;
        for (sequence, signature) in added {
            chain.tree.push(&signature);
            chain.last_sequence = sequence;
            chain.last_signature = signature;
        }
        let sequence = chain.last_sequence as u64 + 1;

        // The other keys of the identity never sign labels on this server
        // unless an admin publishes some, so this is usually all zeros.
        let mut vector_clock = Vec::new();
        for key in server.document.deduplicated_keys() {
            vector_clock.push(if *key == signer {
                sequence
            } else {
                let last: Option<i64> = signed_by(server, key)
                    .order_by_desc(event::Column::Sequence)
                    .select_only()
                    .column(event::Column::Sequence)
                    .into_tuple()
                    .one(db)
                    .await?;
                last.unwrap_or(0) as u64
            });
        }

        Ok(ChainPosition {
            sequence,
            vector_clock,
            previous_signature: chain.last_signature.clone(),
            previous_root: chain
                .tree
                .root(chain.tree.len())
                .map(|root| root.to_vec())
                .unwrap_or_default(),
        })
    }
}

#[tonic::async_trait]
impl MessageHandler for ModerationWorker {
    async fn handle(&self, message: &BorrowedMessage<'_>) -> Outcome {
        let Some(payload) = message.payload() else {
            return Outcome::Commit;
        };

        match self.process(payload).await {
            Ok(()) => Outcome::Commit,
            Err(e) => {
                tracing::warn!(worker = Self::NAME, error = %e, "failed to process event");
                Outcome::Retry
            }
        }
    }
}

/// The server identity's labels events signed by `key`.
fn signed_by(
    server: &ServerIdentity,
    key: &PublicKey,
) -> sea_orm::Select<event::Entity> {
    event::Entity::find()
        .filter(event::Column::Collection.eq(collections::LABELS as i16))
        .filter(event::Column::Identity.eq(server.identity.clone()))
        .filter(event::Column::PublicKeyType.eq(key.key_type as i16))
        .filter(event::Column::PublicKey.eq(key.key.clone()))
}

/// Whether the server has labeled `target` with `label` already.
async fn has_label<C: Connection>(
    db: &mut C,
    server: &ServerIdentity,
    target: &TargetEventKey,
    label: ModerationLabel,
) -> Result<bool, WorkerError> {
    let labels = FeedsRepository::list_labels_for_event_keys(
        db,
        std::slice::from_ref(target),
    )
    .await?;
    Ok(labels.iter().any(|(event, content)| {
        event.identity == server.identity
            && content
                .as_ref()
                .and_then(|content| {
                    Content::decode(content.serialized_bytes.as_slice()).ok()
                })
                .is_some_and(|content| match content.content_body {
                    Some(ContentBody::Labels(labels)) => {
                        labels.label_values.iter().any(|v| v == label.value())
                    }
                    _ => false,
                })
    }))
}

/// The author and content of a report event, if the message is one.
fn report_from(payload: &[u8]) -> Option<(String, Report)> {
    let bundle = EventBundle::decode(payload).ok()?;
    let event =
        Event::decode(bundle.signed_event?.event_bytes.as_slice()).ok()?;
    let content_bytes = bundle.serialized_content?.content_bytes;
    match Content::decode(content_bytes.as_slice())
        .ok()?
        .content_body?
    {
        ContentBody::Report(report) => Some((event.key?.identity, report)),
        _ => None,
    }
}

fn to_target_key(key: &EventKey) -> Option<TargetEventKey> {
    TargetEventKey::from_request(Some(key.clone()), "event_key").ok()
}

fn proto_key(key: &TargetEventKey) -> EventKey {
    EventKey {
        collection: key.collection as i32,
        identity: key.identity.clone(),
        signed_by: Some(PublicKey {
            key_type: key.public_key_type as i32,
            key: key.public_key.clone(),
        }),
        sequence: key.sequence as u64,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::service::proto::{
        ReportCategory, SerializedContent, SignedEvent,
    };

    fn message(identity: &str, body: ContentBody) -> Vec<u8> {
        let event = Event {
            key: Some(EventKey {
                identity: identity.into(),
                ..Default::default()
            }),
            ..Default::default()
        };
        EventBundle {
            signed_event: Some(SignedEvent {
                event_bytes: event.encode_to_vec(),
                ..Default::default()
            }),
            serialized_content: Some(SerializedContent {
                content_bytes: Content {
                    content_body: Some(body),
                }
                .encode_to_vec(),
            }),
            ..Default::default()
        }
        .encode_to_vec()
    }

    #[test]
    fn only_reports_are_picked_up() {
        let report = Report {
            category: ReportCategory::Hate as i32,
            ..Default::default()
        };
        let payload = message("moderator", ContentBody::Report(report.clone()));
        assert_eq!(report_from(&payload), Some(("moderator".into(), report)));

        let labels = ContentBody::Labels(Labels::default());
        assert_eq!(report_from(&message("moderator", labels)), None);
        assert_eq!(report_from(b"not a bundle"), None);
    }

    #[test]
    fn event_keys_convert_both_ways() {
        let key = EventKey {
            collection: collections::PROFILE,
            identity: "identity".into(),
            signed_by: Some(PublicKey {
                key_type: 1,
                key: vec![7; 32],
            }),
            sequence: 4,
        };
        assert_eq!(proto_key(&to_target_key(&key).unwrap()), key);
        assert_eq!(to_target_key(&EventKey::default()), None);
    }
}
