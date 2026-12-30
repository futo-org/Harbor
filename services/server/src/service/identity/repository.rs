use std::collections::HashSet;
use std::time::Duration;

use ::entity::{
    ban, content, content_identity, event, event_proof, identity_audit_log,
    identity_document, moderator, notification,
};
use polycentric_common::merkle;
use polycentric_common::models::collections;
use prost::Message;
use sea_orm::sea_query::{Expr, SelectStatement};
use sea_orm::*;

use crate::data::EventWithContentRow;
use crate::db::{AdvisoryLock, Connection, DbTx, interval};
use crate::service::events::TargetEventKey;
use crate::service::feeds::repository::content_join;
use crate::service::identity::chain;
use crate::service::proto::{ContentDigest, Identity, PublicKey};

const IDENTITY_COLLECTION: i16 = collections::IDENTITY as i16;
/// Events read, and proofs written, per query when rebuilding proofs.
const EVENT_PAGE: u64 = 1000;

#[derive(Debug, Clone)]
pub struct AuthorizedKey {
    pub key: PublicKey,
    pub is_rotation_key: bool,
}

/// Keyset position in the banned-identity list, ordered by
/// `(created_at, identity)` descending.
#[derive(Debug, Clone)]
pub struct BanCursor {
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub identity: String,
}

pub struct Query;

impl Query {
    /// Authorized keys for `identity`'s validated chain head.
    #[tracing::instrument(skip_all)]
    pub async fn authorized_keys<C: Connection>(
        db: &mut C,
        identity: &str,
    ) -> Result<Vec<AuthorizedKey>, DbErr> {
        let Some(content) =
            Self::latest_valid_identity_content(db, identity).await?
        else {
            return Ok(vec![]);
        };

        let mut keys = Vec::new();
        for pk in content.rotation_keys {
            keys.push(AuthorizedKey {
                key: pk,
                is_rotation_key: true,
            });
        }
        for pk in content.signing_keys {
            keys.push(AuthorizedKey {
                key: pk,
                is_rotation_key: false,
            });
        }
        Ok(keys)
    }

    /// The identity's latest valid document, read from `identity_document`.
    #[tracing::instrument(skip_all)]
    pub async fn latest_valid_identity_content<C: Connection>(
        db: &mut C,
        identity: &str,
    ) -> Result<Option<Identity>, DbErr> {
        let head: RelationDef =
            identity_document::Entity::belongs_to(event::Entity)
                .from(identity_document::Column::EventId)
                .to(event::Column::Id)
                .into();
        let document: RelationDef =
            content::Entity::belongs_to(content_identity::Entity)
                .from(content::Column::Id)
                .to(content_identity::Column::ContentId)
                .into();
        let row = identity_document::Entity::find_by_id(identity)
            .select_also(content_identity::Entity)
            .join(JoinType::InnerJoin, head)
            .join(JoinType::InnerJoin, content_join())
            .join(JoinType::InnerJoin, document)
            .one(db)
            .await?;
        let Some((_, Some(content))) = row else {
            return Ok(None);
        };
        Identity::decode(content.identity_bytes.as_slice())
            .map(Some)
            .map_err(|err| {
                DbErr::Custom(format!("undecodable identity document: {err}"))
            })
    }

    /// Whether a proof is stored for the event with `signature`.
    #[tracing::instrument(skip_all)]
    pub async fn has_event_proof<C: Connection>(
        db: &mut C,
        signature: &[u8],
    ) -> Result<bool, DbErr> {
        event_proof::Entity::find()
            .filter(event_proof::Column::Signature.eq(signature))
            .exists(db)
            .await
    }

    /// Stored proofs for the events with `signatures`.
    #[tracing::instrument(skip_all)]
    pub async fn event_proofs<C: Connection>(
        db: &mut C,
        signatures: Vec<Vec<u8>>,
    ) -> Result<Vec<event_proof::Model>, DbErr> {
        if signatures.is_empty() {
            return Ok(Vec::new());
        }
        event_proof::Entity::find()
            .filter(event_proof::Column::Signature.is_in(signatures))
            .all(db)
            .await
    }

    /// True when `public_key` is a rotation key on the latest identity state.
    #[tracing::instrument(skip_all)]
    pub async fn is_rotation_key<C: Connection>(
        db: &mut C,
        identity_key: &str,
        public_key: &[u8],
    ) -> Result<bool, DbErr> {
        let authorized_keys = Self::authorized_keys(db, identity_key).await?;
        Ok(authorized_keys
            .iter()
            .any(|k| k.is_rotation_key && k.key.key.as_slice() == public_key))
    }

    /// True when `identity` has a row in the `moderator` table.
    #[tracing::instrument(skip_all)]
    pub async fn is_moderator<C: Connection>(
        db: &mut C,
        identity: &str,
    ) -> Result<bool, DbErr> {
        moderator::Entity::find_by_id(identity).exists(db).await
    }

    /// Number of events `identity` has.
    #[tracing::instrument(skip_all)]
    pub async fn count_events<C: Connection>(
        db: &mut C,
        identity: &str,
    ) -> Result<u64, DbErr> {
        event::Entity::find()
            .filter(event::Column::Identity.eq(identity))
            .count(db)
            .await
    }

    /// Identities with at least one event signed by `public_key`, with how
    /// many each has. One scan of `events`.
    #[tracing::instrument(skip_all)]
    pub async fn identities_signed_by<C: Connection>(
        db: &mut C,
        public_key: &[u8],
    ) -> Result<Vec<(String, i64)>, DbErr> {
        event::Entity::find()
            .select_only()
            .column(event::Column::Identity)
            .column_as(event::Column::Id.count(), "n")
            .filter(event::Column::PublicKey.eq(public_key.to_vec()))
            .group_by(event::Column::Identity)
            .into_tuple()
            .all(db)
            .await
    }

    /// Number of content rows no event references.
    #[tracing::instrument(skip_all)]
    pub async fn count_orphan_content<C: Connection>(
        db: &mut C,
    ) -> Result<i64, DbErr> {
        let row = db
            .query_one_raw(Statement::from_string(
                DbBackend::Postgres,
                format!(
                    "SELECT count(*) AS n FROM content c WHERE {ORPHAN_CONTENT}"
                ),
            ))
            .await?
            .ok_or_else(|| DbErr::Custom("count returned no row".into()))?;
        row.try_get("", "n")
    }

    /// True when `identity` has a row in the `ban` table.
    #[tracing::instrument(skip_all)]
    pub async fn is_banned<C: Connection>(
        db: &mut C,
        identity: &str,
    ) -> Result<bool, DbErr> {
        ban::Entity::find_by_id(identity).exists(db).await
    }

    /// A page of banned identities, most recently banned first. Ordered
    /// by `(created_at, identity)` descending so the cursor is stable
    /// even when timestamps collide. `after` continues after a previous
    /// page's last row; `query` keeps only identities that begin with it
    /// (case-insensitive prefix). Returns up to `limit` rows.
    #[tracing::instrument(skip_all)]
    pub async fn list_bans<C: Connection>(
        db: &mut C,
        limit: u64,
        after: Option<&BanCursor>,
        query: Option<&str>,
    ) -> Result<Vec<ban::Model>, DbErr> {
        let mut q = ban::Entity::find()
            .order_by_desc(ban::Column::CreatedAt)
            .order_by_desc(ban::Column::Identity)
            .limit(limit);

        if let Some(cursor) = after {
            // Keyset: rows strictly "older" than the cursor in the
            // (created_at, identity) descending order.
            q = q.filter(
                Condition::any()
                    .add(ban::Column::CreatedAt.lt(cursor.created_at))
                    .add(
                        Condition::all()
                            .add(ban::Column::CreatedAt.eq(cursor.created_at))
                            .add(
                                ban::Column::Identity
                                    .lt(cursor.identity.clone()),
                            ),
                    ),
            );
        }

        if let Some(query) = query {
            q = q.filter(ban::Column::Identity.starts_with(query));
        }

        q.all(db).await
    }

    /// Every IDENTITY-collection event (full chain) for each of
    /// `identities`. Sent as hints on feed/thread/list responses so
    /// clients can validate post authors without re-fetching the chain.
    #[tracing::instrument(skip_all)]
    pub async fn list_identity_events_for_identities<C: Connection>(
        db: &mut C,
        identities: Vec<String>,
    ) -> Result<Vec<EventWithContentRow>, DbErr> {
        if identities.is_empty() {
            return Ok(Vec::new());
        }
        event::Entity::find()
            .select_also(content::Entity)
            .join(JoinType::LeftJoin, content_join())
            .filter(
                Expr::col(event::Column::Collection.as_column_ref())
                    .eq(Expr::Constant(IDENTITY_COLLECTION.into())),
            )
            .filter(event::Column::Identity.is_in(identities))
            .order_by_asc(event::Column::Sequence)
            .all(db)
            .await
    }

    /// Returns identities that have data that needs to be pruned.
    #[tracing::instrument(skip_all)]
    pub async fn identities_to_be_pruned<C: Connection>(
        db: &mut C,
        grace_period: Duration,
    ) -> Result<Vec<String>, DbErr> {
        let mut query = SelectStatement::new();
        query
            .expr(Expr::col(
                identity_audit_log::Column::Identity.as_column_ref(),
            ))
            .from(identity_audit_log::Entity)
            // Only deleted action.
            .and_where(
                Expr::col(identity_audit_log::Column::Action.as_column_ref())
                    .eq(Expr::Constant(
                        identity_audit_log::Action::Deleted.into(),
                    )),
            )
            // Grace period has passed.
            .and_where(
                Expr::col(
                    identity_audit_log::Column::Timestamp.as_column_ref(),
                )
                .lte(Expr::current_timestamp().sub(interval(grace_period))),
            )
            // Data hasn't been removed later.
            .and_where(Expr::not_exists({
                let mut q = SelectStatement::new();
                const DATA_REMOVED_AUDIT_LOG: &str = "data_removed_audit_log";
                q.expr(Expr::Constant(true.into()))
                    .from_as(identity_audit_log::Entity, DATA_REMOVED_AUDIT_LOG)
                    .and_where(
                        Expr::col((
                            DATA_REMOVED_AUDIT_LOG,
                            identity_audit_log::Column::Action,
                        ))
                        .eq(Expr::Constant(
                            identity_audit_log::Action::DataRemoved.into(),
                        )),
                    )
                    .and_where(
                        Expr::col((
                            DATA_REMOVED_AUDIT_LOG,
                            identity_audit_log::Column::Identity,
                        ))
                        .eq(Expr::col(
                            identity_audit_log::Column::Identity
                                .as_column_ref(),
                        )),
                    );
                q
            }));
        db.query_all(&query)
            .await?
            .into_iter()
            .map(|row| row.try_get_by(0))
            .collect()
    }

    /// Returns all identities that received a notification from `identity`.
    pub(crate) async fn identities_notified_by_identity<C: Connection>(
        db: &mut C,
        identity: &str,
    ) -> Result<Vec<String>, DbErr> {
        let mut query = SelectStatement::new();
        query
            .distinct()
            .expr(Expr::col(notification::Column::ToIdentity.as_column_ref()))
            .and_where(
                Expr::col(notification::Column::FromIdentity.as_column_ref())
                    .eq(identity),
            )
            .from(notification::Entity);
        db.query_all(&query)
            .await?
            .into_iter()
            .map(|row| row.try_get_by(0))
            .collect()
    }
}

pub struct Mutation;

impl Mutation {
    /// Sets whether `identity` is banned: inserts or deletes its `ban`
    /// row. When banning, records `banned_by` as the issuing moderator.
    /// Idempotent in both directions.
    #[tracing::instrument(skip_all)]
    pub async fn set_banned<C: Connection>(
        db: &mut C,
        identity: &str,
        banned: bool,
        banned_by: &str,
    ) -> Result<(), DbErr> {
        if banned {
            let now = chrono::Utc::now();
            ban::Entity::insert(ban::ActiveModel {
                identity: Set(identity.to_string()),
                banned_by: Set(Some(banned_by.to_string())),
                created_at: Set(now),
                updated_at: Set(now),
            })
            .on_conflict(
                sea_query::OnConflict::column(ban::Column::Identity)
                    .update_columns([
                        ban::Column::BannedBy,
                        ban::Column::UpdatedAt,
                    ])
                    .to_owned(),
            )
            .exec_without_returning(db)
            .await?;
        } else {
            ban::Entity::delete_by_id(identity).exec(db).await?;
        }
        Ok(())
    }

    /// Erases up to `limit` matching events with ids above `after`, and
    /// everything derived from them. Content another event still references
    /// is kept, otherwise an identity could erase a victim's content by
    /// referencing its digests. Blobs are left for the caller; see
    /// `service::erase_identity`, which loops over batches.
    ///
    /// Works through temp tables so nothing scales with the event count on
    /// the client, hence the transaction. Returns `None` once no events match.
    #[tracing::instrument(skip_all)]
    pub async fn erase_events_batch(
        db: &mut DbTx<'_>,
        identity: &str,
        limit: u64,
    ) -> Result<ErasedBatch, DbErr> {
        // Collect the events and content we're going to delete this batch.
        let res = db
            .execute_raw(Statement::from_sql_and_values(
                DbBackend::Postgres, "
                CREATE TEMP TABLE erase_events ON COMMIT DROP AS (
                  SELECT *
                  FROM (
                    SELECT id FROM events WHERE events.identity = $1
                    UNION ALL
                    SELECT id FROM deleted_event WHERE deleted_event.identity = $1
                  )
                  LIMIT $2
                )",
                [identity.into(), limit.into()],
            ))
            .await?;
        if res.rows_affected() == 0 {
            return Ok(ErasedBatch::default());
        }
        erase_collected(db).await
    }

    /// Erases every event `public_key` signed, in one pass. The operator
    /// command's path for a key with many identities.
    #[tracing::instrument(skip_all)]
    pub async fn erase_events_signed_by(
        db: &mut DbTx<'_>,
        public_key: &[u8],
    ) -> Result<ErasedBatch, DbErr> {
        let res = db
            .execute_raw(Statement::from_sql_and_values(
                DbBackend::Postgres,
                "CREATE TEMP TABLE erase_events ON COMMIT DROP AS
                 SELECT id
                 FROM events
                 WHERE events.public_key = $1",
                [public_key.to_vec().into()],
            ))
            .await?;
        if res.rows_affected() == 0 {
            return Ok(ErasedBatch::default());
        }
        erase_collected(db).await
    }

    /// Erases the one event at `key` the same way as a batch.
    #[tracing::instrument(skip_all)]
    pub async fn erase_event(
        db: &mut DbTx<'_>,
        key: &TargetEventKey,
    ) -> Result<ErasedBatch, DbErr> {
        let res = db
            .execute_raw(Statement::from_sql_and_values(
                DbBackend::Postgres,
                "CREATE TEMP TABLE erase_events ON COMMIT DROP AS
                 SELECT id
                 FROM events
                 WHERE events.collection = $1
                   AND events.identity = $2
                   AND events.public_key_type = $3
                   AND events.public_key = $4
                   AND events.sequence = $5",
                [
                    key.collection.into(),
                    key.identity.clone().into(),
                    key.public_key_type.into(),
                    key.public_key.clone().into(),
                    key.sequence.into(),
                ],
            ))
            .await?;
        if res.rows_affected() == 0 {
            return Ok(ErasedBatch::default());
        }
        erase_collected(db).await
    }

    /// Deletes what is keyed by the identity rather than by event: the
    /// notifications and per-event counts. Run once after the batches.
    /// Counts on other events that include their interactions are left as-is.
    #[tracing::instrument(skip_all)]
    pub async fn erase_derived<C: Connection>(
        db: &mut C,
        identities: &[String],
    ) -> Result<(), DbErr> {
        for (table, column) in CACHE_EVENT_IDENTITY_COLUMNS {
            db.execute_raw(Statement::from_sql_and_values(
                DbBackend::Postgres,
                format!("DELETE FROM {table} WHERE {column} = ANY($1)"),
                [identities.to_vec().into()],
            ))
            .await?;
        }
        Ok(())
    }

    /// Rebuilds the identity's document and its revoked keys' event proofs.
    #[tracing::instrument(skip_all)]
    pub async fn rebuild_identity_document(
        db: &mut DbTx<'_>,
        identity: &str,
    ) -> Result<(), DbErr> {
        Self::delete_identity_document(db, identity).await?;

        let rows = Query::list_identity_events_for_identities(
            db,
            vec![identity.to_string()],
        )
        .await?;
        let Some((event_id, document)) =
            chain::validated_chain_head(identity, &rows)
        else {
            return Ok(());
        };
        identity_document::Entity::insert(identity_document::ActiveModel {
            identity: ActiveValue::Set(identity.to_string()),
            event_id: ActiveValue::Set(event_id),
        })
        .exec_without_returning(db)
        .await?;

        let collections: HashSet<i32> = document
            .revocation_bounds
            .iter()
            .flat_map(|bound| &bound.targets)
            .map(|target| target.collection)
            .collect();
        for collection in collections {
            // Page through the collection, keeping only what the tree needs.
            let mut ids = Vec::new();
            let mut after = 0;
            let mut events = Vec::new();
            loop {
                let page = event::Entity::find()
                    .filter(event::Column::Collection.eq(collection as i16))
                    .filter(event::Column::Identity.eq(identity))
                    .filter(event::Column::Id.gt(after))
                    .order_by_asc(event::Column::Id)
                    .limit(EVENT_PAGE)
                    .all(db)
                    .await?;
                let Some(last) = page.last() else {
                    break;
                };
                after = last.id;
                for event in page {
                    // Events that do not decode are not leaves.
                    let Some(order) = merkle::canonical_key(
                        &event.event_bytes,
                        &event.signature,
                    ) else {
                        continue;
                    };
                    let signer = PublicKey {
                        key_type: event.public_key_type as i32,
                        key: event.public_key,
                    };
                    ids.push(event.id);
                    events.push((signer, order));
                }
            }
            let proofs: Vec<_> =
                merkle::revocation_proofs(&document, collection, &events)
                    .into_iter()
                    .map(|(event, proof)| event_proof::ActiveModel {
                        event_id: ActiveValue::Set(ids[event]),
                        identity: ActiveValue::Set(identity.to_string()),
                        signature: ActiveValue::Set(events[event].1.2.clone()),
                        target_signature: ActiveValue::Set(
                            proof.target_signature,
                        ),
                        leaf_index: ActiveValue::Set(proof.leaf_index as i64),
                        audit_path: ActiveValue::Set(proof.audit_path.concat()),
                    })
                    .collect();
            for chunk in proofs.chunks(EVENT_PAGE as usize) {
                event_proof::Entity::insert_many(chunk.to_vec())
                    .exec_without_returning(db)
                    .await?;
            }
        }
        Ok(())
    }

    /// Deletes the identity's document and event proofs. Holds the
    /// identity's document lock until the transaction ends.
    #[tracing::instrument(skip_all)]
    pub async fn delete_identity_document(
        db: &mut DbTx<'_>,
        identity: &str,
    ) -> Result<(), DbErr> {
        AdvisoryLock::identity_document(identity).lock(db).await?;
        event_proof::Entity::delete_many()
            .filter(event_proof::Column::Identity.eq(identity))
            .exec(db)
            .await?;
        identity_document::Entity::delete_by_id(identity)
            .exec(db)
            .await?;
        Ok(())
    }

    /// Moves all events of `identity` to the [`deleted_event`] table and
    /// deletes its document and event proofs.
    #[tracing::instrument(skip_all)]
    pub async fn delete_identity(
        db: &mut DbTx<'_>,
        identity: &str,
    ) -> Result<(), DbErr> {
        Self::delete_identity_document(db, identity).await?;

        // NOTE: SeaORM's `InsertStatement` type at the time of writing doesn't
        // support getting the columns from a delete statement, only from a
        // select one, so this has to be written manually.

        let query = "WITH
        deleted_events AS (
          DELETE FROM events
          WHERE identity = $1
          RETURNING *
        )
        INSERT INTO deleted_event
        SELECT *
        FROM deleted_events";

        let stmt = Statement {
            sql: query.to_owned(),
            values: Some(Values(vec![identity.into()])),
            db_backend: DbBackend::Postgres,
        };

        db.execute_raw(stmt).await?;
        Ok(())
    }

    /// Record an audit action.
    ///
    /// Either `caller_identity` or `caller_public_key` must be not `None`.
    #[tracing::instrument(skip_all)]
    pub async fn audit_action<C: Connection>(
        db: &mut C,
        identity: String,
        action: identity_audit_log::Action,
        by: PerformedBy,
    ) -> Result<(), DbErr> {
        let (by, caller_identity, caller_public_key) = match by {
            PerformedBy::System => {
                (identity_audit_log::PerformedBy::System, None, None)
            }
            PerformedBy::AdminCli => {
                (identity_audit_log::PerformedBy::AdminCli, None, None)
            }
            PerformedBy::Identity {
                identity,
                public_key,
            } => (
                identity_audit_log::PerformedBy::Identity,
                Some(identity),
                Some(public_key),
            ),
        };
        let model = identity_audit_log::ActiveModel {
            id: ActiveValue::NotSet,
            identity: ActiveValue::Set(identity),
            action: ActiveValue::Set(action),
            by: ActiveValue::Set(by),
            by_identity: ActiveValue::Set(caller_identity),
            by_public_key: ActiveValue::Set(caller_public_key),
            timestamp: ActiveValue::NotSet,
        };
        identity_audit_log::Entity::insert(model)
            .exec_without_returning(db)
            .await?;
        Ok(())
    }
}

/// See [`identity_audit_log::PerformedBy`].
pub(crate) enum PerformedBy {
    System,
    AdminCli,
    Identity {
        identity: String,
        public_key: String,
    },
}

/// Deletes the events listed in the `erase_events` temp table, the cache
/// rows and tallies derived from them, and the content only they used.
#[tracing::instrument(skip_all)]
async fn erase_collected(db: &mut DbTx<'_>) -> Result<ErasedBatch, DbErr> {
    db.execute_unprepared(
        "CREATE TEMP TABLE erase_content ON COMMIT DROP AS
         SELECT DISTINCT content.id
         FROM erase_events
         LEFT JOIN events ON events.id = erase_events.id
         LEFT JOIN deleted_event ON deleted_event.id = erase_events.id
         INNER JOIN content ON
           (
               events.content_digest_type = content.digest_type
               AND events.content_digest_bytes = content.digest_bytes
           ) OR (
               deleted_event.content_digest_type = content.digest_type
               AND deleted_event.content_digest_bytes = content.digest_bytes
           )",
    )
    .await?;
    db.execute_unprepared("ANALYZE erase_events; ANALYZE erase_content")
        .await?;

    // Delete from tables based on event id.
    for (table, column) in CACHE_EVENT_ID_COLUMNS {
        db.execute_unprepared(&format!(
            "DELETE FROM {table} WHERE {column} IN (SELECT id FROM erase_events)"
        ))
        .await?;
    }

    // NOTE: this can conflict the gravity cron job, which rewrites every
    // tally in one long update. Previously this skipped locked rows, but
    // need to update the tallies based on deleted reactions below, which
    // would be lost if we skipped deletion here.
    db.execute_unprepared(
        "DELETE FROM interaction_tally
             USING erase_events
             WHERE interaction_tally.event_id = erase_events.id",
    )
    .await?;

    // Delete reactions, replies, reposts and quotes and update the tallies.
    db.execute_unprepared("
        WITH
        deleted_reaction AS (
          DELETE FROM reaction
          USING erase_events
          WHERE reaction.event_id = erase_events.id
             OR reaction.on_post = erase_events.id
          RETURNING on_post, positive
        ),
        deleted_replies AS (
          DELETE FROM reply
          USING erase_events
          WHERE reply.event_id = erase_events.id
             OR reply.post = erase_events.id
          RETURNING post
        ),
        deleted_reposts AS (
          DELETE FROM repost
          USING erase_events
          WHERE repost.event_id = erase_events.id
             OR repost.post = erase_events.id
          RETURNING post
        ),
        deleted_quotes AS (
          DELETE FROM quote
          USING erase_events
          WHERE quote.event_id = erase_events.id
             OR quote.post = erase_events.id
          RETURNING post
        ),
        grouped_updates AS (
          SELECT
            post,
            SUM(positive_count_diff) AS positive_count_diff,
            SUM(negative_count_diff) AS negative_count_diff,
            SUM(reply_count_diff) AS reply_count_diff,
            SUM(repost_count_diff) AS repost_count_diff,
            SUM(quote_count_diff) AS quote_count_diff
          FROM (
            -- Reactions.
            SELECT
              deleted_reaction.on_post AS post,
              CASE WHEN deleted_reaction.positive THEN 1 ELSE 0 END AS positive_count_diff,
              CASE WHEN deleted_reaction.positive THEN 0 ELSE 1 END AS negative_count_diff,
              0 AS reply_count_diff,
              0 AS repost_count_diff,
              0 AS quote_count_diff
            FROM deleted_reaction
            -- Replies.
            UNION ALL
            SELECT
              deleted_replies.post,
              0 AS positive_count_diff,
              0 AS negative_count_diff,
              1 AS reply_count_diff,
              0 AS repost_count_diff,
              0 AS quote_count_diff
            FROM deleted_replies
            -- Reposts.
            UNION ALL
            SELECT
              deleted_reposts.post,
              0 AS positive_count_diff,
              0 AS negative_count_diff,
              0 AS reply_count_diff,
              1 AS repost_count_diff,
              0 AS quote_count_diff
            FROM deleted_reposts
            -- Quotes
            UNION ALL
            SELECT
              deleted_quotes.post,
              0 AS positive_count_diff,
              0 AS negative_count_diff,
              0 AS reply_count_diff,
              0 AS repost_count_diff,
              1 AS quote_count_diff
            FROM deleted_quotes
          )
          GROUP BY post
        )
        UPDATE interaction_tally SET
          reaction_positive_count = reaction_positive_count - grouped_updates.positive_count_diff,
          reaction_negative_count = reaction_negative_count - grouped_updates.negative_count_diff,
          reply_count = reply_count - grouped_updates.reply_count_diff,
          repost_count = repost_count - grouped_updates.repost_count_diff,
          quote_count = quote_count - grouped_updates.quote_count_diff,
          decayed_count = decay_interaction_count(
            (reaction_positive_count - grouped_updates.positive_count_diff)
              + (reply_count - grouped_updates.reply_count_diff)
              + (repost_count - grouped_updates.repost_count_diff)
              + (quote_count - grouped_updates.quote_count_diff),
            events.created_at
          ),
          updated_at = CURRENT_TIMESTAMP
        FROM grouped_updates
        INNER JOIN events ON grouped_updates.post = events.id
        WHERE interaction_tally.event_id = grouped_updates.post",
    )
    .await?;

    // Delete reactions attributed to URLs and update the summaries.
    db.execute_unprepared(
        "WITH
        deleted_reaction AS (
          DELETE FROM attributed_to_reaction
          USING erase_events
          WHERE attributed_to_reaction.event_id = erase_events.id
          RETURNING attributed_to_reaction.url, attributed_to_reaction.positive
        ),
        grouped_updates AS (
          SELECT
            url,
            COUNT(*) FILTER (WHERE positive) AS upvote_count_diff,
            COUNT(*) FILTER (WHERE NOT positive) AS downvote_count_diff
          FROM deleted_reaction
          GROUP BY url
        )
        UPDATE attributed_to_reaction_summaries SET
          upvote_count = upvote_count - grouped_updates.upvote_count_diff,
          downvote_count = downvote_count - grouped_updates.downvote_count_diff
        FROM grouped_updates
        WHERE attributed_to_reaction_summaries.url = grouped_updates.url",
    )
    .await?;

    // Actually delete the events.
    let mut events = db
        .execute_unprepared("DELETE FROM events USING erase_events WHERE events.id = erase_events.id")
        .await?
        .rows_affected();
    events += db
        .execute_unprepared("DELETE FROM deleted_event USING erase_events WHERE deleted_event.id = erase_events.id")
        .await?
        .rows_affected();

    // Delete the content rows which are unique to the events we've deleted
    // above.
    db.execute_unprepared(
        "DELETE FROM erase_content
        USING content
        WHERE content.id = erase_content.id AND (
          EXISTS (
            SELECT TRUE
            FROM events
            WHERE events.content_digest_type = content.digest_type
              AND events.content_digest_bytes = content.digest_bytes
          ) OR EXISTS (
            SELECT TRUE
            FROM deleted_event
            WHERE deleted_event.content_digest_type = content.digest_type
              AND deleted_event.content_digest_bytes = content.digest_bytes
          )
        )",
    )
    .await?;
    let (content, blobs) = delete_content_rows(db).await?;

    Ok(ErasedBatch {
        erased: Erased {
            events,
            content,
            blobs: blobs.len() as u64,
        },
        blobs,
    })
}

impl Mutation {
    /// Deletes content no event references. Returns the count and the blobs
    /// left for the caller to remove.
    #[tracing::instrument(skip_all)]
    pub async fn prune_orphan_content(
        db: &mut DbTx<'_>,
    ) -> Result<(u64, Vec<ContentDigest>), DbErr> {
        db.execute_unprepared(&format!(
            "CREATE TEMP TABLE erase_content ON COMMIT DROP AS \
             SELECT c.id FROM content c WHERE {ORPHAN_CONTENT}"
        ))
        .await?;
        delete_content_rows(db).await
    }
}

const ORPHAN_CONTENT: &str = "NOT EXISTS (\
    SELECT 1 FROM events e \
    WHERE e.content_digest_type = c.digest_type \
      AND e.content_digest_bytes = c.digest_bytes)";

/// Cache tables and the columns in them that hold event ids.
const CACHE_EVENT_ID_COLUMNS: &[(&str, &str)] = &[
    ("follow", "event_id"),
    ("block", "event_id"),
    ("post", "event_id"),
    ("attributed_to_post", "event_id"),
    ("profile", "event_id"),
    ("event_proof", "event_id"),
    ("calendar_event_rsvp", "event_id"),
    ("calendar_event_rsvp", "on_event"),
    // NOTE: not including the reaction, reply, repost and quote tables here.
    // `erase_collected` deletes those rows separately, because it needs them to
    // update the tallies of the posts they interacted with.
];

/// Cache tables and the columns in them that hold identities.
const CACHE_EVENT_IDENTITY_COLUMNS: &[(&str, &str)] = &[
    ("notification", "from_identity"),
    ("notification", "to_identity"),
    ("notification_read_marker", "identity"),
    ("moderator", "identity"),
    ("pairing_session", "issuer_identity"),
    ("pairing_session_claimer", "issuer_identity"),
    ("follow", "followee"),
    // NOTE: not including the ban, block or identity_audit_log tables here, we
    // want to keep that.
    // NOTE: for the post, profile, quote, reaction, reply and repost table the
    // rows are deleted using the event id. This also true for identities in the
    // follower column of the follow table, but not for the followee column
    // (hence it's included above).
];

const CONTENT_CHILD_TABLES: [&str; 23] = [
    "content_attributed_to_reaction",
    "content_blob",
    "content_block",
    "content_calendar_event",
    "content_calendar_event_host",
    "content_calendar_event_rsvp",
    "content_delete",
    "content_follow",
    "content_identity",
    "content_media_animated_image",
    "content_media_image",
    "content_media_video",
    "content_media",
    "content_label",
    "content_post_attributed_url",
    "content_post",
    "content_profile_update",
    "content_reaction",
    "content_report",
    "content_repost",
    "content_verification_claim",
    "content_verification_target",
    "content_verification_verify",
];

#[derive(Default)]
pub struct Erased {
    pub events: u64,
    pub content: u64,
    pub blobs: u64,
}

#[derive(Default)]
pub struct ErasedBatch {
    pub erased: Erased,
    /// Blobs no content references any more, for the caller to remove.
    pub blobs: Vec<ContentDigest>,
}

/// Deletes the content rows listed in the `erase_content` temp table and
/// their child rows. Returns the count and the blobs no content references
/// any more.
#[tracing::instrument(skip_all)]
async fn delete_content_rows(
    db: &mut DbTx<'_>,
) -> Result<(u64, Vec<ContentDigest>), DbErr> {
    db.execute_unprepared(
        "CREATE TEMP TABLE erase_blobs ON COMMIT DROP AS \
         SELECT DISTINCT b.digest_type, b.digest_bytes FROM content_blob b \
         JOIN erase_content x ON x.id = b.content_id",
    )
    .await?;

    for table in CONTENT_CHILD_TABLES {
        db.execute_unprepared(&format!(
            "DELETE FROM {table} WHERE content_id IN (SELECT id FROM erase_content)"
        ))
        .await?;
    }
    let content = db
        .execute_unprepared(
            "DELETE FROM content WHERE id IN (SELECT id FROM erase_content)",
        )
        .await?
        .rows_affected();

    let blobs = db
        .query_all_raw(Statement::from_string(
            DbBackend::Postgres,
            "SELECT b.digest_type, b.digest_bytes FROM erase_blobs b \
             WHERE NOT EXISTS (\
               SELECT 1 FROM content_blob cb \
               WHERE cb.digest_type = b.digest_type \
                 AND cb.digest_bytes = b.digest_bytes)",
        ))
        .await?
        .iter()
        .map(|row| {
            Ok(ContentDigest {
                r#type: i32::from(row.try_get::<i16>("", "digest_type")?),
                value: row.try_get("", "digest_bytes")?,
            })
        })
        .collect::<Result<Vec<_>, DbErr>>()?;
    Ok((content, blobs))
}
