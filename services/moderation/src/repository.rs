use moderation_entity::processed_content_model::{
    ActiveModel, Entity as ProcessedContent, Model as ProcessedContentModel, Status,
};
use moderation_entity::{
    created_content_model, created_event_model, moderator_model, ncmec_report_image_model,
    ncmec_report_model,
};
use polycentric_common::merkle;
use polycentric_common::models::protos_v2::{
    ContentDigest, EventBundle, SerializedContent, SignedEvent,
};
use sea_orm::{
    ActiveModelTrait,
    ActiveValue::NotSet,
    ActiveValue::Set,
    ColumnTrait, Condition, ConnectionTrait, DatabaseConnection, DbErr, EntityTrait, QueryFilter,
    QueryOrder, QuerySelect, SelectExt, TransactionTrait,
    sea_query::{Expr, ExprTrait, OnConflict, value::prelude::serde_json},
};
use std::collections::HashMap;
use std::time::Duration;
use time::OffsetDateTime;

use crate::ncmec_reports::ReportedImage;
use crate::polycentric::{ChainHead, CreatedEvent};

/// Persist an event we created (and its content) to the moderation DB, in
/// a single transaction. Re-publishing the same event is a no-op via the
/// primary keys (content digest / event key) — duplicates are ignored.
pub async fn persist_created(db: &DatabaseConnection, created: &CreatedEvent) -> Result<(), DbErr> {
    let txn = db.begin().await?;

    if let Some(digest) = created.event.content_digest.as_ref() {
        let content = created_content_model::ActiveModel {
            digest_type: Set(digest.r#type),
            digest_bytes: Set(digest.value.clone()),
            serialized_bytes: Set(created.content_bytes.clone()),
            created_at: Set(OffsetDateTime::now_utc()),
        };
        // Ignore a duplicate content row (already stored under this digest).
        created_content_model::Entity::insert(content)
            .on_conflict(
                OnConflict::columns([
                    created_content_model::Column::DigestType,
                    created_content_model::Column::DigestBytes,
                ])
                .do_nothing()
                .to_owned(),
            )
            .exec_without_returning(&txn)
            .await?;
    }

    let key = created
        .event
        .key
        .as_ref()
        .ok_or_else(|| DbErr::Custom("created event missing key".to_string()))?;
    let signed_by = key
        .signed_by
        .as_ref()
        .ok_or_else(|| DbErr::Custom("created event key missing signed_by".to_string()))?;

    let event = created_event_model::ActiveModel {
        collection: Set(key.collection),
        identity: Set(key.identity.clone()),
        public_key_type: Set(signed_by.key_type),
        public_key: Set(signed_by.key.clone()),
        sequence: Set(key.sequence as i64),
        content_digest_type: Set(created.event.content_digest.as_ref().map(|d| d.r#type)),
        content_digest_bytes: Set(created
            .event
            .content_digest
            .as_ref()
            .map(|d| d.value.clone())),
        signature: Set(created.signature.clone()),
        previous_signature: Set(created.event.previous_signature.clone()),
        previous_root: Set(created.event.previous_root.clone()),
        event_bytes: Set(created.event_bytes.clone()),
        created_at: Set(OffsetDateTime::from_unix_timestamp_nanos(
            (created.event.created_at as i128) * 1_000_000,
        )
        .unwrap_or_else(|_| OffsetDateTime::now_utc())),
    };
    // A duplicate event key means we authored the same sequence twice —
    // surface it as an error (rolls back the content insert above too).
    event.insert(&txn).await?;

    txn.commit().await
}

/// Read the next chain position for events we author in
pub async fn chain_head<C: ConnectionTrait>(
    db: &C,
    collection: i32,
    identity: &str,
    public_key_type: i32,
    public_key: &[u8],
) -> Result<ChainHead, DbErr> {
    let rows = created_event_model::Entity::find()
        .filter(created_event_model::Column::Collection.eq(collection))
        .filter(created_event_model::Column::Identity.eq(identity))
        .filter(created_event_model::Column::PublicKeyType.eq(public_key_type))
        .filter(created_event_model::Column::PublicKey.eq(public_key.to_vec()))
        .all(db)
        .await?;

    let next_sequence = rows
        .iter()
        .map(|r| r.sequence)
        .max()
        .map(|s| s as u64 + 1)
        .unwrap_or(1);

    // Canonical ordering depends on each event's full bytes (vector-clock
    // sum, created_at) paired with its signature — both stored per row.
    let canonical = merkle::canonical_signatures(
        rows.iter()
            .map(|r| (r.event_bytes.as_slice(), r.signature.as_slice())),
    );
    let previous_signature = canonical.last().cloned().unwrap_or_default();
    let previous_root = merkle::merkle_tree_hash(&canonical)
        .map(|h| h.to_vec())
        .unwrap_or_default();

    Ok(ChainHead {
        next_sequence,
        previous_signature,
        previous_root,
    })
}

/// Every event this service has authored for `identity`, rebuilt into
/// bundles (with their content) so they can be loaded into the core client
/// and diffed against what each server holds.
pub async fn created_bundles<C: ConnectionTrait>(
    db: &C,
    identity: &str,
) -> Result<Vec<EventBundle>, DbErr> {
    let events = created_event_model::Entity::find()
        .filter(created_event_model::Column::Identity.eq(identity))
        .all(db)
        .await?;

    let contents = created_content_model::Entity::find().all(db).await?;
    let content_by_digest: HashMap<(i32, &[u8]), &[u8]> = contents
        .iter()
        .map(|c| {
            (
                (c.digest_type, c.digest_bytes.as_slice()),
                c.serialized_bytes.as_slice(),
            )
        })
        .collect();

    Ok(events
        .iter()
        .map(|e| {
            let serialized_content = e
                .content_digest_type
                .zip(e.content_digest_bytes.as_ref())
                .and_then(|(t, b)| content_by_digest.get(&(t, b.as_slice())))
                .map(|bytes| SerializedContent {
                    content_bytes: bytes.to_vec(),
                });

            EventBundle {
                signed_event: Some(SignedEvent {
                    signature: e.signature.clone(),
                    event_bytes: e.event_bytes.clone(),
                }),
                serialized_content,
                event_proofs: vec![],
                meta: None,
            }
        })
        .collect())
}

/// Returns if already stored content with this digest
pub async fn created_content_exists<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
) -> Result<bool, DbErr> {
    created_content_model::Entity::find_by_id((digest_type, digest_bytes))
        .exists(db)
        .await
}

pub async fn is_moderator<C: ConnectionTrait>(db: &C, identity: &str) -> Result<bool, DbErr> {
    moderator_model::Entity::find_by_id(identity.to_owned())
        .exists(db)
        .await
}

/// Return the content reference, if any, from the database
pub async fn get_content<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
) -> Result<Option<ProcessedContentModel>, DbErr> {
    // Composite primary key: (digest_type, digest_bytes).
    ProcessedContent::find_by_id((digest_type, digest_bytes))
        .one(db)
        .await
}

/// Insert a new row in the `PENDING` state, before processing begins.
pub async fn create_pending<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
) -> Result<ProcessedContentModel, DbErr> {
    ActiveModel {
        digest_type: Set(digest_type),
        digest_bytes: Set(digest_bytes),
        created_at: Set(OffsetDateTime::now_utc()),
        updated_at: Set(OffsetDateTime::now_utc()),
        status: Set(Status::Pending),
        is_csam: Set(None),
        azure_response: Set(None),
    }
    .insert(db)
    .await
}

/// Store a successful Azure result, moving the row to `SUCCESS`.
pub async fn store_azure_result<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
    azure_response: serde_json::Value,
) -> Result<ProcessedContentModel, DbErr> {
    ActiveModel {
        digest_type: Set(digest_type),
        digest_bytes: Set(digest_bytes),
        created_at: NotSet,
        updated_at: Set(OffsetDateTime::now_utc()),
        status: Set(Status::Success),
        is_csam: Set(Some(false)),
        azure_response: Set(Some(azure_response)),
    }
    .update(db)
    .await
}

pub struct NewNcmecReport {
    pub author_identity: String,
    /// Protobuf-encoded `EventKey`.
    pub event_key: Vec<u8>,
    pub incident_at: OffsetDateTime,
    pub images: Vec<ReportedImage>,
}

pub async fn mark_csam_and_queue_report(
    db: &DatabaseConnection,
    digest_type: i32,
    digest_bytes: Vec<u8>,
    report: Option<NewNcmecReport>,
) -> Result<(), DbErr> {
    let txn = db.begin().await?;
    mark_csam(&txn, digest_type, digest_bytes.clone()).await?;
    if let Some(report) = report {
        let now = OffsetDateTime::now_utc();
        let row = ncmec_report_model::ActiveModel {
            digest_type: Set(digest_type),
            digest_bytes: Set(digest_bytes.clone()),
            created_at: Set(now),
            updated_at: Set(now),
            author_identity: Set(report.author_identity),
            event_key: Set(report.event_key),
            incident_at: Set(report.incident_at),
            ncmec_report_id: Set(None),
            attempts: Set(0),
            last_error: Set(None),
            claimed_until: Set(None),
            finished_at: Set(None),
        };

        let inserted = ncmec_report_model::Entity::insert(row)
            .on_conflict(
                OnConflict::columns([
                    ncmec_report_model::Column::DigestType,
                    ncmec_report_model::Column::DigestBytes,
                ])
                .do_nothing()
                .to_owned(),
            )
            .exec_without_returning(&txn)
            .await?;

        if inserted > 0 && !report.images.is_empty() {
            let images =
                report
                    .images
                    .into_iter()
                    .map(|image| ncmec_report_image_model::ActiveModel {
                        report_digest_type: Set(digest_type),
                        report_digest_bytes: Set(digest_bytes.clone()),
                        image_digest_type: Set(image.digest.r#type),
                        image_digest_bytes: Set(image.digest.value),
                        mime: Set(image.mime),
                    });

            ncmec_report_image_model::Entity::insert_many(images)
                .on_conflict(
                    OnConflict::columns([
                        ncmec_report_image_model::Column::ReportDigestType,
                        ncmec_report_image_model::Column::ReportDigestBytes,
                        ncmec_report_image_model::Column::ImageDigestType,
                        ncmec_report_image_model::Column::ImageDigestBytes,
                    ])
                    .do_nothing()
                    .to_owned(),
                )
                .exec_without_returning(&txn)
                .await?;
        }
    }
    txn.commit().await
}

pub async fn ncmec_report_images<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
) -> Result<Vec<ReportedImage>, DbErr> {
    use ncmec_report_image_model::Column;
    ncmec_report_image_model::Entity::find()
        .filter(Column::ReportDigestType.eq(digest_type))
        .filter(Column::ReportDigestBytes.eq(digest_bytes))
        .order_by_asc(Column::ImageDigestType)
        .order_by_asc(Column::ImageDigestBytes)
        .all(db)
        .await
        .map(|rows| {
            rows.into_iter()
                .map(|row| ReportedImage {
                    digest: ContentDigest {
                        r#type: row.image_digest_type,
                        value: row.image_digest_bytes,
                    },
                    mime: row.mime,
                })
                .collect()
        })
}

pub async fn unfinished_ncmec_reports<C: ConnectionTrait>(
    db: &C,
    limit: u64,
) -> Result<Vec<ncmec_report_model::Model>, DbErr> {
    ncmec_report_model::Entity::find()
        .filter(ncmec_report_claimable(OffsetDateTime::now_utc()))
        .order_by_asc(ncmec_report_model::Column::CreatedAt)
        .limit(limit)
        .all(db)
        .await
}

fn ncmec_report_claimable(now: OffsetDateTime) -> Condition {
    use ncmec_report_model::Column;
    Condition::all().add(Column::FinishedAt.is_null()).add(
        Condition::any()
            .add(Column::ClaimedUntil.is_null())
            .add(Column::ClaimedUntil.lt(now)),
    )
}

/// Claim an NCMEC report for a duration. Returns false when it has already
/// been finished or claimed by another worker in the latency window
/// before the claim is written.
pub async fn claim_ncmec_report<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
    duration: Duration,
) -> Result<bool, DbErr> {
    use ncmec_report_model::Column;
    let now = OffsetDateTime::now_utc();
    let result = ncmec_report_model::Entity::update_many()
        .col_expr(Column::ClaimedUntil, Expr::value(now + duration))
        .filter(Column::DigestType.eq(digest_type))
        .filter(Column::DigestBytes.eq(digest_bytes))
        .filter(ncmec_report_claimable(now))
        .exec(db)
        .await?;
    Ok(result.rows_affected == 1)
}

/// Record the CyberTipline report ID when a worker is working on a report, or set
/// `None` when retracting a report
pub async fn set_ncmec_report_id<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
    report_id: Option<i64>,
) -> Result<(), DbErr> {
    use ncmec_report_model::Column;
    ncmec_report_model::Entity::update_many()
        .col_expr(Column::NcmecReportId, Expr::value(report_id))
        .col_expr(Column::UpdatedAt, Expr::value(OffsetDateTime::now_utc()))
        .filter(Column::DigestType.eq(digest_type))
        .filter(Column::DigestBytes.eq(digest_bytes))
        .exec(db)
        .await?;
    Ok(())
}

pub async fn finish_ncmec_report<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
) -> Result<(), DbErr> {
    use ncmec_report_model::Column;
    let now = OffsetDateTime::now_utc();
    ncmec_report_model::Entity::update_many()
        .col_expr(Column::FinishedAt, Expr::value(now))
        .col_expr(Column::UpdatedAt, Expr::value(now))
        .col_expr(
            Column::ClaimedUntil,
            Expr::value(Option::<OffsetDateTime>::None),
        )
        .col_expr(Column::LastError, Expr::value(Option::<String>::None))
        .filter(Column::DigestType.eq(digest_type))
        .filter(Column::DigestBytes.eq(digest_bytes))
        .exec(db)
        .await?;
    Ok(())
}

/// Record a failed attempt, and prevent new attempts for `backoff`
/// duration.
pub async fn fail_ncmec_report<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
    error: String,
    backoff: Duration,
) -> Result<(), DbErr> {
    use ncmec_report_model::Column;
    let now = OffsetDateTime::now_utc();
    ncmec_report_model::Entity::update_many()
        .col_expr(Column::Attempts, Expr::col(Column::Attempts).add(1))
        .col_expr(Column::LastError, Expr::value(Some(error)))
        .col_expr(Column::ClaimedUntil, Expr::value(Some(now + backoff)))
        .col_expr(Column::UpdatedAt, Expr::value(now))
        .filter(Column::DigestType.eq(digest_type))
        .filter(Column::DigestBytes.eq(digest_bytes))
        .exec(db)
        .await?;
    Ok(())
}

/// Mark content as CSAM, moving the row to `SUCCESS` with `is_csam = true`.
/// Used when PhotoDNA matches before Azure runs, so `azure_response` stays empty
pub async fn mark_csam<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
) -> Result<ProcessedContentModel, DbErr> {
    ActiveModel {
        digest_type: Set(digest_type),
        digest_bytes: Set(digest_bytes),
        created_at: NotSet,
        updated_at: Set(OffsetDateTime::now_utc()),
        status: Set(Status::Success),
        is_csam: Set(Some(true)),
        azure_response: NotSet,
    }
    .update(db)
    .await
}

/// Mark an existing row as `FAILED` (e.g. the provider call errored).
pub async fn mark_failed<C: ConnectionTrait>(
    db: &C,
    digest_type: i32,
    digest_bytes: Vec<u8>,
) -> Result<ProcessedContentModel, DbErr> {
    ActiveModel {
        digest_type: Set(digest_type),
        digest_bytes: Set(digest_bytes),
        created_at: NotSet,
        updated_at: Set(OffsetDateTime::now_utc()),
        status: Set(Status::Failed),
        is_csam: NotSet,
        azure_response: NotSet,
    }
    .update(db)
    .await
}
