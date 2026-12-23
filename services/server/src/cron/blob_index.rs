//! Job to sync the local (in db) blob index with the content store.

use std::mem::replace;
use std::time::Instant;

use chrono::{DateTime, Utc};
use entity::blob_index;
use polycentric_common::models::protos_v2::{ContentDigest, ContentDigestType};
use sea_orm::ActiveValue;
use tokio_stream::StreamExt;

use crate::db::{Connection, DbConn};
use crate::service::content::content_filestore::ContentFilestore;
use crate::service::content::content_repository::{Mutation, Query};

/// Number of blobs to insert into the table in one query.
const BATCH_SIZE: usize = 200;

/// # Notes
///
/// This one way sync, it only adds the blobs locally that are in the content
/// store, but not in the local index. It doesn't remove blobs from the local
/// index that aren't in the content store any more.
///
/// If `dry_run` is true the blobs are only counted, not added to the index.
///
/// The [blob prune] job will remove any unused blobs from the content store.
///
/// [blob prune]: crate::cron::blob_prune
pub(crate) async fn sync(
    db: &mut DbConn,
    filestore: &ContentFilestore,
    dry_run: bool,
) -> Result<(), String> {
    let start = Instant::now();
    tracing::info!(%dry_run, "synchronising blob index with content store");

    let mut processed = 0;
    let mut skipped = 0;
    let mut added = 0;

    tracing::debug!("listing blobs in content store");
    let mut objects = filestore.list_objects();
    let mut buffer = Vec::with_capacity(BATCH_SIZE);
    while let Some(result) = objects.next().await {
        let object = match result {
            Ok(object) => object,
            Err(error) => {
                tracing::warn!(%error, "failed to list objects in content store");
                return Err(error.to_string());
            }
        };

        // Skip blob without a key (seems unlikely).
        let Some(key) = object.key else {
            tracing::debug!("skipped object without key");
            skipped += 1;
            continue;
        };
        let (digest_type, digest_value) = match ContentDigest::from_id(&key) {
            Some(digest) => (digest.r#type, digest.value),
            None => {
                tracing::warn!(%key, "object has an unexpected key format");
                (ContentDigestType::Unspecified as i32, Vec::new())
            }
        };
        let size = object.size.unwrap_or(0);
        let last_modified = match object.last_modified {
            Some(last_modified) => {
                DateTime::from_timestamp_nanos(last_modified.as_nanos() as i64)
            }
            None => Utc::now(),
        };

        buffer.push(blob_index::ActiveModel {
            key: ActiveValue::Set(key),
            digest_type: ActiveValue::Set(digest_type),
            digest_value: ActiveValue::Set(digest_value),
            size: ActiveValue::Set(size),
            last_modified: ActiveValue::Set(last_modified.into()),
        });

        if buffer.len() == buffer.capacity() {
            let blobs = replace(&mut buffer, Vec::with_capacity(BATCH_SIZE));
            update_blob_index(db, blobs, dry_run, &mut processed, &mut added)
                .await?;
        }
    }

    if !buffer.is_empty() {
        update_blob_index(db, buffer, dry_run, &mut processed, &mut added)
            .await?;
    }

    tracing::info!(processed, skipped, added, %dry_run, elapsed = ?start.elapsed(), "synced blob index");
    Ok(())
}

async fn update_blob_index<C: Connection>(
    db: &mut C,
    blobs: Vec<blob_index::ActiveModel>,
    dry_run: bool,
    processed: &mut u64,
    added: &mut u64,
) -> Result<(), String> {
    *processed += blobs.len() as u64;
    let result = if dry_run {
        Query::count_missing_blob_index(db, blobs).await
    } else {
        Mutation::update_blob_index(db, blobs).await
    };
    match result {
        Ok(a) => {
            *added += a;
            Ok(())
        }
        Err(error) => {
            tracing::warn!(%error, "failed update blob index");
            Err(error.to_string())
        }
    }
}
