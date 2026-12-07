//! Reporting CSAM matches to the NCMEC CyberTipline.
//!
//! A PhotoDNA match copies the matched images into the quarantine bucket and
//! queues an `ncmec_report` row (see `process` in `main.rs`). The worker
//! here schedules filing with the endpoint for every `ncmec_report` row.
//! Filing is retried until NCMEC accepts the finished report.

use std::{sync::Arc, time::Duration};

use common_object_store::ObjectStore;
use moderation_entity::ncmec_report_model;
use polycentric_common::models::{
    collections,
    protos_v2::{ContentDigest, EventKey},
};
use prost::Message;
use sea_orm::DatabaseConnection;
use sha2::{Digest, Sha256};
use tokio::sync::Notify;

use crate::{
    config,
    providers::{
        ncmec::{
            CODE_REPORT_ALREADY_FINISHED, CODE_REPORT_ALREADY_RETRACTED,
            CODE_REPORT_DOES_NOT_EXIST, FileDetails, NcmecClient, Report, Reporter,
        },
        photodna::PhotoDnaClient,
    },
    repository,
};

/// How often the worker looks for reports to file, besides when woken by a
/// newly queued one.
const FILING_BATCH_INTERVAL: Duration = Duration::from_secs(60 * 10);
const FILING_BATCH_SIZE: u64 = 1;
/// How long a worker reserves a report it is filing.
const CLAIM_DURATION: Duration = Duration::from_secs(60 * 10);
/// Retry delay after failures. Delay time doubles every failure, up to [`MAX_BACKOFF`].
const BASE_BACKOFF: Duration = Duration::from_secs(60);
const MAX_BACKOFF: Duration = Duration::from_secs(60 * 60);

#[derive(Clone)]
pub struct NcmecReportContext {
    pub client: NcmecClient,
    /// Quarantine bucket holds CSAM matched images for a year, as
    /// required by law
    pub quarantine: ObjectStore,
    /// Used to wake the worker and file a report immediately
    pub wake: Arc<Notify>,
}

/// A matched CSAM image of a report, held in the quarantine bucket.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReportedImage {
    pub digest: ContentDigest,
    /// Empty if unknown.
    pub mime: String,
}

/// Get the web URL of the event that was reported.
pub fn content_url(app_url: &str, key: &EventKey) -> String {
    let identity = &key.identity;
    match (key.collection, key.signed_by.as_ref()) {
        (collections::FEED, Some(signer)) => {
            let fingerprint = hex::encode(&signer.key[..signer.key.len().min(8)]);
            format!("{app_url}/{identity}/post/{fingerprint}/{}", key.sequence)
        }
        _ => format!("{app_url}/{identity}"),
    }
}

/// Run the filing worker in the background
pub fn spawn_worker(db: DatabaseConnection, ncmec: NcmecReportContext) {
    tokio::spawn(async move {
        loop {
            file_batch(&db, &ncmec).await;
            tokio::select! {
                () = tokio::time::sleep(FILING_BATCH_INTERVAL) => {}
                () = ncmec.wake.notified() => {}
            }
        }
    });
}

/// File a batch of reports to the NCMEC.
async fn file_batch(db: &DatabaseConnection, ncmec: &NcmecReportContext) {
    let rows = match repository::unfinished_ncmec_reports(db, FILING_BATCH_SIZE).await {
        Ok(rows) => rows,
        Err(e) => {
            tracing::error!(error = %e, "failed to list NCMEC reports");
            return;
        }
    };

    for row in rows {
        let digest_fp = hex::encode(&row.digest_bytes[..row.digest_bytes.len().min(8)]);
        match repository::claim_ncmec_report(
            db,
            row.digest_type,
            row.digest_bytes.clone(),
            CLAIM_DURATION,
        )
        .await
        {
            Ok(true) => {}
            Ok(false) => continue,
            Err(e) => {
                tracing::error!(error = %e, digest = digest_fp, "failed to claim NCMEC report");
                continue;
            }
        }

        let (outcome, recorded) = match file_report(db, ncmec, &row).await {
            Ok(()) => {
                tracing::info!(digest = digest_fp, "NCMEC report filed");
                let recorded =
                    repository::finish_ncmec_report(db, row.digest_type, row.digest_bytes.clone())
                        .await;
                ("finished", recorded)
            }
            Err(error) => {
                tracing::error!(
                    error,
                    digest = digest_fp,
                    attempts = row.attempts + 1,
                    "failed to file NCMEC report"
                );
                let recorded = repository::fail_ncmec_report(
                    db,
                    row.digest_type,
                    row.digest_bytes.clone(),
                    error,
                    backoff(row.attempts),
                )
                .await;
                ("failed", recorded)
            }
        };
        count_report(outcome);

        if let Err(e) = recorded {
            tracing::error!(error = %e, digest = digest_fp, "failed to record NCMEC report outcome");
            // A future retry should detect that the filing was completed
        }
    }
}

fn backoff(attempts: i32) -> Duration {
    (BASE_BACKOFF * (1 << attempts)).min(MAX_BACKOFF)
}

fn count_report(outcome: &'static str) {
    opentelemetry::global::meter("moderation")
        .u64_counter("moderation_ncmec_reports")
        .build()
        .add(1, &[opentelemetry::KeyValue::new("outcome", outcome)]);
}

async fn file_report(
    db: &DatabaseConnection,
    ncmec: &NcmecReportContext,
    row: &ncmec_report_model::Model,
) -> Result<(), String> {
    let client = &ncmec.client;

    // Rather than attempting to reconcile a failed report, we retract and start again.
    if let Some(report_id) = row.ncmec_report_id {
        match client.retract(report_id).await {
            Ok(()) => {}
            Err(e)
                if matches!(
                    e.code(),
                    Some(CODE_REPORT_DOES_NOT_EXIST | CODE_REPORT_ALREADY_RETRACTED)
                ) => {}
            Err(e) if e.code() == Some(CODE_REPORT_ALREADY_FINISHED) => return Ok(()),
            Err(e) => return Err(format!("retract report {report_id}: {e}")),
        }
        repository::set_ncmec_report_id(db, row.digest_type, row.digest_bytes.clone(), None)
            .await
            .map_err(|e| format!("clear report id: {e}"))?;
    }

    let reported = repository::ncmec_report_images(db, row.digest_type, row.digest_bytes.clone())
        .await
        .map_err(|e| format!("list report images: {e}"))?;
    if reported.is_empty() {
        return Err("report has no images".to_string());
    }
    let mut images = Vec::with_capacity(reported.len());
    for image in reported {
        let bytes = ncmec
            .quarantine
            .read_blob(&image.digest)
            .await
            .map_err(|e| format!("read quarantined image {}: {e}", image.digest.to_id()))?;
        images.push((image, bytes));
    }

    let event_key =
        EventKey::decode(row.event_key.as_slice()).map_err(|e| format!("decode event key: {e}"))?;
    let config = config::get();
    let ncmec_config = config.ncmec.as_ref().ok_or("NCMEC is not configured")?;
    let url = config
        .app_url
        .as_deref()
        .map(|app_url| content_url(app_url, &event_key));
    let additional_info = report_info(&event_key, row);

    let report_id = client
        .submit(&Report {
            reporter: Reporter {
                email: ncmec_config.reporter_email.clone(),
                first_name: ncmec_config.reporter_first_name.clone(),
                last_name: ncmec_config.reporter_last_name.clone(),
            },
            incident_at: row.incident_at,
            url,
            reported_identity: row.author_identity.clone(),
            additional_info,
        })
        .await
        .map_err(|e| format!("submit: {e}"))?;

    repository::set_ncmec_report_id(
        db,
        row.digest_type,
        row.digest_bytes.clone(),
        Some(report_id),
    )
    .await
    .map_err(|e| format!("record report id {report_id}: {e}"))?;

    for (image, bytes) in images {
        let hint = (!image.mime.is_empty()).then_some(image.mime.as_str());
        let mime = PhotoDnaClient::resolve_content_type(hint, &bytes);
        let sha256_hex = hex::encode(Sha256::digest(&bytes));
        let file_name = format!("{}.{}", hex::encode(&image.digest.value), extension(mime));
        let file_id = client
            .upload(report_id, file_name, mime, bytes)
            .await
            .map_err(|e| format!("upload {}: {e}", image.digest.to_id()))?;
        client
            .file_info(&FileDetails {
                report_id,
                file_id: &file_id,
                sha256_hex: &sha256_hex,
                additional_info: "Matched known CSAM via Microsoft PhotoDNA.",
            })
            .await
            .map_err(|e| format!("fileinfo {}: {e}", image.digest.to_id()))?;
    }

    match client.finish(report_id).await {
        Ok(()) => Ok(()),
        Err(e) if e.code() == Some(CODE_REPORT_ALREADY_FINISHED) => Ok(()),
        Err(e) => Err(format!("finish report {report_id}: {e}")),
    }
}

/// A string to pass into the `additionalInfo` field of the
fn report_info(key: &EventKey, row: &ncmec_report_model::Model) -> String {
    let signer = key
        .signed_by
        .as_ref()
        .map(|k| hex::encode(&k.key))
        .unwrap_or_default();
    format!(
        "Detected automatically by a Microsoft PhotoDNA hash match; not reviewed by staff. \
         Harbor/Polycentric event: identity {}, collection {}, signer key {signer}, sequence {}. \
         Content digest {}.",
        key.identity,
        key.collection,
        key.sequence,
        ContentDigest {
            r#type: row.digest_type,
            value: row.digest_bytes.clone(),
        }
        .to_id(),
    )
}

fn extension(mime: &str) -> &'static str {
    match mime {
        "image/png" => "png",
        "image/gif" => "gif",
        "image/bmp" => "bmp",
        "image/tiff" => "tiff",
        "image/webp" => "webp",
        _ => "jpg",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use polycentric_common::models::protos_v2::PublicKey;

    fn key(collection: i32) -> EventKey {
        EventKey {
            collection,
            identity: "ident".to_string(),
            signed_by: Some(PublicKey {
                key_type: 1,
                key: (0u8..32).collect(),
            }),
            sequence: 7,
        }
    }
}
