mod config;
mod context;
mod db;
mod labels;
mod ncmec_reports;
mod polycentric;
mod providers;
mod repository;
mod sampling;

use std::collections::HashMap;
use std::convert::Infallible;
use std::fmt;
use std::io;
use std::ops::ControlFlow;
use std::time::Duration;

use common_kafka::{BorrowedMessage, Consumer, Message, Offset};
use common_object_store::{ObjectStore, ObjectStoreConfig};
use context::Context;
use ncmec_reports::{NcmecReportContext, ReportedMedia};
use polycentric::{PolycentricClient, PublishError};
use polycentric_common::models::{
    collections,
    protos_v2::{
        AnimatedImageSet, Blob, Content, Event, EventBundle, EventKey, FieldKind, ImageSet, Media,
        Report, ReportCategory, VerificationSchema, Video, VideoSet, content::ContentBody,
        media::Media as MediaVariant,
    },
};
use providers::{
    azure::{AzureClient, ModerationRequest, client::AzureError},
    ncmec::NcmecClient,
    photodna::{PhotoDnaClient, PhotoDnaError},
};
// Aliased: `Message` above is rdkafka's message trait; this brings the
// prost decode trait into scope without shadowing it.
use prost::Message as ProstMessage;
use sampling::ScanError;
use sea_orm::error::SqlErr;
use sea_orm::sea_query::value::prelude::serde_json;

/// Duration before retrying a Retry event
const RETRY_BACKOFF: Duration = Duration::from_secs(2);

/// Number of times a message is retried before it is skipped.
const MAX_RETRIES: u32 = 5;

const PHOTODNA_MAX_SCANS: usize = 64;
const AZURE_MAX_SCANS: usize = 32;

/// What to do with the consumed message's offset.
enum Outcome {
    /// Done. Store the offset so it is committed and not redelivered.
    Commit,
    /// Transient failure — seek back so the message is re-delivered and
    /// retried (see the consume loop). After [`MAX_RETRIES`] it is skipped.
    Retry,
}

/// The content carried by an `EventBundle`, keyed by its content digest.
struct BundleContent {
    author_identity: String,
    event_key: EventKey,
    created_at_ms: u64,
    digest_type: i32,
    digest_bytes: Vec<u8>,
    content: Content,
}

/// First 8 bytes of a content digest as hex, for log context.
fn digest_fp(digest: &[u8]) -> String {
    hex::encode(&digest[0..digest.len().min(8)])
}

/// Messages handled, by outcome (committed / retried / skipped).
static WORKER_MESSAGES: std::sync::LazyLock<opentelemetry::metrics::Counter<u64>> =
    std::sync::LazyLock::new(|| {
        opentelemetry::global::meter("moderation")
            .u64_counter("worker_messages")
            .build()
    });

fn count_message(outcome: &'static str) {
    WORKER_MESSAGES.add(
        1,
        &[
            opentelemetry::KeyValue::new("group", "moderation"),
            opentelemetry::KeyValue::new("outcome", outcome),
        ],
    );
}

/// Pull the content, digest, and author out of a bundle. Returns
/// `None` when the bundle carries no content or cannot be interpreted.
fn content_from_bundle(bundle: EventBundle) -> Option<BundleContent> {
    // No serialized content means there is nothing to moderate (e.g. a
    // delete or reaction event).
    let serialized_content = bundle.serialized_content?;

    // The content digest lives on the Event, which is serialized inside the
    // SignedEvent. It is the dedup key for moderation.
    let signed_event = match bundle.signed_event {
        Some(s) => s,
        None => {
            tracing::warn!("bundle missing signed_event");
            return None;
        }
    };

    let event = match Event::decode(signed_event.event_bytes.as_slice()) {
        Ok(e) => e,
        Err(e) => {
            tracing::warn!(error = ?e, "failed to decode Event");
            return None;
        }
    };

    let digest = match event.content_digest {
        Some(d) => d,
        None => {
            tracing::warn!("event missing content_digest");
            return None;
        }
    };

    let event_key = match event.key {
        Some(key) => key,
        None => {
            tracing::warn!("event missing key");
            return None;
        }
    };

    let content = match Content::decode(serialized_content.content_bytes.as_slice()) {
        Ok(c) => c,
        Err(e) => {
            tracing::warn!(error = ?e, "failed to decode Content");
            return None;
        }
    };

    Some(BundleContent {
        author_identity: event_key.identity.clone(),
        event_key,
        created_at_ms: event.created_at,
        digest_type: digest.r#type,
        digest_bytes: digest.value,
        content,
    })
}

/// User-supplied text carried by the content, if any.
fn content_text(content: &Content) -> Option<String> {
    match content.content_body.as_ref()? {
        ContentBody::Post(post) => {
            let mut parts = Vec::new();
            if !post.text.is_empty() {
                parts.push(post.text.as_str());
            }
            // Link previews carry user-/site-supplied text worth moderating.
            for link in &post.links {
                for field in [
                    Some(&*link.title),
                    link.description.as_deref(),
                    Some(&*link.url),
                ] {
                    if let Some(field) = field
                        && !field.is_empty()
                    {
                        parts.push(field);
                    }
                }
            }
            Some(parts.join("\n"))
        }
        ContentBody::ProfileUpdate(profile) => {
            let mut parts = Vec::new();
            if let Some(name) = &profile.name {
                parts.push(name.clone());
            }
            if let Some(description) = &profile.description {
                parts.push(description.clone());
            }
            if let Some(alias) = &profile.alias {
                parts.push(alias.clone());
            }
            (!parts.is_empty()).then(|| parts.join("\n"))
        }
        ContentBody::VerificationClaim(claim) => {
            // Claims carry their schema inline, and any client can publish any
            // schema, so its texts are user-supplied too.
            let schema =
                VerificationSchema::decode(claim.schema.as_ref()?.schema_bytes.as_slice()).ok()?;
            let mut parts = vec![schema.name.as_str(), schema.description.as_str()];
            for field_def in &schema.fields {
                parts.push(field_def.description.as_str());
                if field_def.kind() == FieldKind::String
                    && let Some(value) = claim.fields.get(&field_def.key)
                    && let Ok(value) = std::str::from_utf8(value)
                {
                    parts.push(value);
                }
            }
            parts.retain(|part| !part.is_empty());
            (!parts.is_empty()).then(|| parts.join("\n"))
        }
        _ => None,
    }
}

#[derive(Clone, Copy)]
enum MediaRef<'a> {
    Images(&'a ImageSet),
    Videos(&'a VideoSet),
    AnimatedImages(&'a AnimatedImageSet),
}

/// Get all media items associated with a content message
fn content_media(content: &Content) -> Vec<MediaRef<'_>> {
    fn to_media_ref(media: &[Media]) -> impl Iterator<Item = MediaRef<'_>> {
        media
            .iter()
            .filter_map(|media| match media.media.as_ref()? {
                MediaVariant::ImageSet(set) => Some(MediaRef::Images(set)),
                MediaVariant::VideoSet(set) => Some(MediaRef::Videos(set)),
                MediaVariant::AnimatedImageSet(set) => Some(MediaRef::AnimatedImages(set)),
            })
    }
    match content.content_body.as_ref() {
        Some(ContentBody::Post(post)) => {
            #[allow(deprecated)] // Continue to collect deprecated images field for moderation
            let images = &post.images;
            images
                .iter()
                .map(MediaRef::Images)
                .chain(to_media_ref(&post.media))
                .collect()
        }
        Some(ContentBody::VerificationClaim(claim)) => {
            #[allow(deprecated)] // Continue to collect deprecated images field for moderation
            let images = &claim.images;
            images
                .iter()
                .map(MediaRef::Images)
                .chain(to_media_ref(&claim.media))
                .collect()
        }
        Some(ContentBody::ProfileUpdate(profile)) => profile
            .avatar
            .iter()
            .chain(profile.banner.iter())
            .map(MediaRef::Images)
            .collect(),
        _ => Vec::new(),
    }
}

/// Push `blob` if it has a digest not already in `blobs`.
fn push_unique<'a>(blobs: &mut Vec<&'a Blob>, blob: Option<&'a Blob>) {
    if let Some(blob) = blob
        && let Some(digest) = &blob.digest
        && !blobs.iter().any(|b| b.digest.as_ref() == Some(digest))
    {
        blobs.push(blob);
    }
}

/// Select only the first element of every media set (image set, video set,
/// etc.) of the media items passed in, for moderation purposes. We optimistically
/// assume that every element of the set are "variants" that only differ in
/// resolution, not content.
fn select_moderation_blobs<'a>(media: &[MediaRef<'a>]) -> (Vec<&'a Blob>, Vec<&'a Blob>) {
    let mut images = Vec::new();
    let mut videos = Vec::new();
    for item in media {
        let video = match *item {
            MediaRef::Images(set) => {
                push_unique(
                    &mut images,
                    set.images.first().and_then(|image| image.blob.as_ref()),
                );
                continue;
            }
            MediaRef::Videos(set) => set.videos.first(),
            MediaRef::AnimatedImages(set) => {
                let Some(animated) = set.images.first() else {
                    continue;
                };
                match animated.transcoded.as_ref().filter(|v| v.blob.is_some()) {
                    Some(video) => Some(video),
                    None => {
                        let original = animated.image.as_ref().and_then(|i| i.blob.as_ref());
                        push_unique(&mut videos, original);
                        continue;
                    }
                }
            }
        };
        if let Some(video) = video {
            push_unique(&mut videos, video.blob.as_ref());
            push_unique(
                &mut images,
                video.thumbnails.as_ref().and_then(|image_set| {
                    image_set
                        .images
                        .first()
                        .and_then(|image| image.blob.as_ref())
                }),
            );
        }
    }
    (images, videos)
}

/// Every blob of every variant in the media, for quarantining/purging
/// when CSAM is matched.
fn select_all_blobs<'a>(media: &[MediaRef<'a>]) -> Vec<&'a Blob> {
    let mut blobs = Vec::new();

    let push_images = |set: Option<&'a ImageSet>, blobs: &mut Vec<&'a Blob>| {
        for image in set.into_iter().flat_map(|set| &set.images) {
            push_unique(blobs, image.blob.as_ref());
        }
    };
    let push_video = |video: &'a Video, blobs: &mut Vec<&'a Blob>| {
        push_unique(blobs, video.blob.as_ref());
        push_images(video.thumbnails.as_ref(), blobs);
    };

    for item in media {
        match *item {
            MediaRef::Images(set) => push_images(Some(set), &mut blobs),
            MediaRef::Videos(set) => {
                for video in &set.videos {
                    push_video(video, &mut blobs);
                }
            }
            MediaRef::AnimatedImages(set) => {
                for animated in &set.images {
                    push_unique(
                        &mut blobs,
                        animated.image.as_ref().and_then(|i| i.blob.as_ref()),
                    );
                    if let Some(video) = &animated.transcoded {
                        push_video(video, &mut blobs);
                    }
                }
            }
        }
    }
    blobs
}

/// First 8 bytes of a blob's digest as hex, for logging
fn blob_fp(blob: &Blob) -> String {
    blob.digest
        .as_ref()
        .map(|digest| digest_fp(&digest.value))
        .unwrap_or_default()
}

/// Scan procedure across all images and videos provided to it, budgeted up to
/// a max of `total`
async fn scan_media<B, E: fmt::Display>(
    ctx: &Context,
    images: &[&Blob],
    videos: &[&Blob],
    total: usize,
    mut scan: impl AsyncFnMut(&[u8], &str) -> Result<ControlFlow<B>, E>,
) -> Result<ControlFlow<B>, E> {
    let budget = sampling::budget(total, images.len(), videos.len());
    for blob in &images[budget.images..] {
        tracing::warn!(
            digest = blob_fp(blob),
            "scan limit reached, image not scanned"
        );
    }

    for blob in &images[..budget.images] {
        let Some(digest) = &blob.digest else { continue };
        match ctx.blobs.read_blob(digest).await {
            Ok(bytes) => {
                if let ControlFlow::Break(found) = scan(&bytes, &blob.mime_type).await? {
                    return Ok(ControlFlow::Break(found));
                }
            }
            Err(e) => {
                tracing::warn!(error = %e, digest = blob_fp(blob), "failed to fetch image blob")
            }
        }
    }

    for (blob, frames) in videos.iter().zip(budget.frames) {
        if frames == 0 {
            tracing::warn!(
                digest = blob_fp(blob),
                "scan limit reached, video not scanned"
            );
            continue;
        }
        match sampling::scan_video(&ctx.blobs, blob, frames, &mut scan).await {
            Ok(ControlFlow::Break(found)) => return Ok(ControlFlow::Break(found)),
            Ok(ControlFlow::Continue(())) => {}
            Err(ScanError::Scan(e)) => return Err(e),
            Err(e) => tracing::warn!(error = %e, digest = blob_fp(blob), "video not scanned"),
        }
    }
    Ok(ControlFlow::Continue(()))
}

/// PhotoDNA checking, always returns false when PhotoDNA is not configured.
async fn photodna_match(ctx: &Context, images: &[&Blob], videos: &[&Blob]) -> Result<bool, ()> {
    let Some(photodna) = &ctx.photodna else {
        return Ok(false);
    };
    let flow = scan_media(
        ctx,
        images,
        videos,
        PHOTODNA_MAX_SCANS,
        async |bytes: &[u8], mime: &str| {
            let hint = (!mime.is_empty()).then_some(mime);
            Ok::<_, PhotoDnaError>(if photodna.is_match(bytes, hint).await? {
                ControlFlow::Break(())
            } else {
                ControlFlow::Continue(())
            })
        },
    )
    .await
    .map_err(|e| tracing::warn!(error = %e, "photodna match error"))?;
    Ok(flow.is_break())
}

async fn quarantine_blobs<'a>(
    ctx: &Context,
    ncmec: &NcmecReportContext,
    blobs: &[&'a Blob],
) -> Result<Vec<&'a Blob>, ()> {
    let mut quarantined = Vec::with_capacity(blobs.len());
    for &blob in blobs {
        let Some(digest) = &blob.digest else { continue };
        let bytes = match ctx.blobs.read_blob(digest).await {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                tracing::warn!(
                    digest = blob_fp(blob),
                    "CSAM media missing, not quarantined"
                );
                continue;
            }
            Err(e) => {
                tracing::error!(error = %e, "failed to read CSAM media for quarantine");
                return Err(());
            }
        };
        if let Err(e) = ncmec.quarantine.write_blob(digest, bytes).await {
            tracing::error!(error = %e, "failed to quarantine CSAM media");
            return Err(());
        }
        quarantined.push(blob);
    }
    Ok(quarantined)
}

async fn purge_blobs(ctx: &Context, blobs: &[&Blob]) -> Result<(), ()> {
    let mut ok = true;
    for digest in blobs.iter().filter_map(|blob| blob.digest.as_ref()) {
        if let Err(e) = ctx.blobs.delete_blob(digest).await {
            tracing::error!(error = %e, "failed to purge CSAM media blob");
            ok = false;
        }
    }
    if ok { Ok(()) } else { Err(()) }
}

/// Azure moderation over all images and sampling video frames, returning raw
/// responses.
async fn moderate(
    ctx: &Context,
    content: &Content,
    images: &[&Blob],
    videos: &[&Blob],
) -> Result<serde_json::Value, ()> {
    let Some(client) = &ctx.azure else {
        return Ok(no_findings());
    };

    // Azure rejects text over 10k characters, or 1k when sent with an image,
    // so we clip the rest.
    let text = content_text(content);
    let clip = |max_chars| {
        text.as_deref()
            .map(|text| text.chars().take(max_chars).collect::<String>())
    };
    let image_text = clip(1_000);

    let mut image_results = Vec::new();
    let ControlFlow::Continue(()) = scan_media(
        ctx,
        images,
        videos,
        AZURE_MAX_SCANS,
        async |bytes: &[u8], _mime: &str| {
            if let Some(request) = ModerationRequest::from_parts(image_text.as_deref(), Some(bytes))
            {
                image_results.push(client.analyze(request).await?);
            }
            // Ensure we scan every image
            Ok::<_, AzureError>(ControlFlow::<Infallible>::Continue(()))
        },
    )
    .await
    .map_err(|e| tracing::warn!(error = %e, "azure analyze error"))?;

    let text_result = if image_results.is_empty() {
        let text = clip(10_000);
        match ModerationRequest::from_parts(text.as_deref(), None) {
            Some(request) => Some(
                client
                    .analyze(request)
                    .await
                    .map_err(|e| tracing::warn!(error = %e, "azure analyze error"))?,
            ),
            None => None,
        }
    } else {
        None
    };

    Ok(serde_json::json!({
        "text": text_result,
        "images": image_results,
    }))
}

/// An Azure-shaped response carrying no findings, used when automatic content scoring
/// is disabled.
fn no_findings() -> serde_json::Value {
    serde_json::json!({ "text": null, "images": [] })
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Load .env before anything reads the environment.
    common_dotenv::load(".env");
    let config = config::init()?;

    common_telemetry::init();
    common_telemetry::init_metrics("moderation");

    // Shared connection, then run migrations on every load.
    let (db, ro_db) = db::connect().await?;
    db::run_migrations(&db).await?;

    let azure = match &config.azure {
        Some(azure) => Some(AzureClient::new(
            &azure.endpoint,
            &azure.key,
            &azure.api_version,
            &azure.multimodal_api_version,
        )),
        None => {
            tracing::warn!(
                "Azure Content Safety not configured; labels now published only from moderator reports"
            );
            None
        }
    };
    let blobs = ObjectStore::new(ObjectStoreConfig::from_env()?).await;

    // PhotoDNA is optional: if it is not configured, warn and moderate
    // with Azure alone
    let photodna = match &config.photodna_key {
        Some(key) => Some(PhotoDnaClient::new(&config.photodna_endpoint, key, true)),
        None => {
            tracing::warn!("PhotoDNA not configured, CSAM scanning disabled");
            None
        }
    };

    // Our own Polycentric identity, used to sign + publish labels events.
    let polycentric = PolycentricClient::new(config)?;
    // Reconcile with the servers before consuming: pulls our identity state
    // so the first labels event we author continues our chain correctly, and
    // re-pushes anything a server missed while it (or we) was unavailable.
    let created = repository::created_bundles(&ro_db, polycentric.identity())
        .await
        .unwrap_or_else(|e| {
            tracing::warn!(error = %e, "could not load authored events for sync");
            Vec::new()
        });
    polycentric.sync(created).await;

    // Set up quarantine bucket to store CSAM matches
    let ncmec = match &config.ncmec {
        Some(ncmec_config) => {
            let quarantine_config = ObjectStoreConfig::csam_quarantine_from_env()?;
            let quarantine = ObjectStore::new(quarantine_config).await;
            let ncmec = NcmecReportContext {
                client: NcmecClient::new(
                    &ncmec_config.endpoint,
                    &ncmec_config.username,
                    &ncmec_config.password,
                ),
                quarantine,
                wake: Default::default(),
            };
            ncmec_reports::spawn_worker(db.clone(), ncmec.clone());
            Some(ncmec)
        }
        None => {
            if photodna.is_some() {
                tracing::error!(
                    "NCMEC not configured: CSAM matches will not be reported to the \
                     CyberTipline and their media will not be preserved"
                );
            }
            None
        }
    };

    let ctx = Context {
        db,
        ro_db,
        azure,
        photodna,
        ncmec,
        blobs,
        polycentric,
    };

    // Listen to a Kafka topic of all events.
    let consumer = common_kafka::build_consumer("moderation", &["events"]).await;

    // Failure counts for messages currently being retried.
    let mut attempts: HashMap<(i32, i64), u32> = HashMap::new();

    loop {
        let message = match consumer.recv().await {
            Ok(message) => message,
            Err(e) => {
                tracing::warn!(error = %e, "kafka error");
                continue;
            }
        };

        let coord = (message.partition(), message.offset());

        match process(&ctx, &message).await {
            Outcome::Commit => {
                attempts.remove(&coord);
                count_message("committed");
                if let Err(e) = consumer.store_offset_from_message(&message) {
                    tracing::warn!(error = %e, "failed to store offset");
                }
            }
            Outcome::Retry => {
                let failures = {
                    let count = attempts.entry(coord).or_insert(0);
                    *count += 1;
                    *count
                };

                if failures > MAX_RETRIES {
                    count_message("skipped");
                    // Retries exhausted. Skip so the partition can make progress.
                    tracing::error!(
                        partition = coord.0,
                        offset = coord.1,
                        failures,
                        "message failed repeatedly; skipping"
                    );
                    attempts.remove(&coord);
                    if let Err(e) = consumer.store_offset_from_message(&message) {
                        tracing::warn!(error = %e, "failed to store offset after skip");
                    }
                } else {
                    count_message("retried");
                    // Seek back so the next poll re-delivers this message, then
                    // back off to avoid a hot loop.
                    if let Err(e) = consumer.seek(
                        message.topic(),
                        message.partition(),
                        Offset::Offset(message.offset()),
                        Duration::from_secs(5),
                    ) {
                        tracing::warn!(error = %e, "failed to seek for retry");
                    }
                    tokio::time::sleep(RETRY_BACKOFF).await;
                }
            }
        }
    }
}

/// Validate, deduplicate, and run moderation for a single consumed message.
async fn process(ctx: &Context, message: &BorrowedMessage<'_>) -> Outcome {
    // Key is a protobuf-encoded EventKey, payload a protobuf EventBundle
    // (see the server's put_events Kafka publish).
    let key = message
        .key()
        .and_then(|bytes| match EventKey::decode(bytes) {
            Ok(k) => Some(k),
            Err(e) => {
                tracing::warn!(error = ?e, "failed to decode EventKey");
                None
            }
        });

    let bundle = match message.payload() {
        Some(bytes) => match EventBundle::decode(bytes) {
            Ok(b) => b,
            Err(e) => {
                tracing::warn!(error = ?e, "failed to decode EventBundle");
                return Outcome::Commit;
            }
        },
        None => return Outcome::Commit,
    };

    let BundleContent {
        author_identity,
        event_key,
        created_at_ms,
        digest_type,
        digest_bytes,
        content,
    } = match content_from_bundle(bundle) {
        Some(c) => c,
        None => return Outcome::Commit,
    };

    if let Some(ContentBody::Report(report)) = &content.content_body {
        return process_moderator_report(ctx, &author_identity, report).await;
    }

    let media = content_media(&content);
    let (images, videos) = select_moderation_blobs(&media);
    if content_text(&content).is_none() && images.is_empty() && videos.is_empty() {
        return Outcome::Commit;
    }

    // Obtain the Azure result: reuse a prior one if this content was already
    // processed, otherwise run Azure now and persist the outcome.
    // Read from primary db to avoid potential collissions.
    let azure_response = match repository::get_content(&ctx.db, digest_type, digest_bytes.clone())
        .await
    {
        // Already processed by Azure — skip the Azure step and reuse the
        // stored result (we still confirm the labels event below).
        Ok(Some(row)) => match row.azure_response {
            Some(response) => response,
            None => {
                if row.is_csam == Some(true) {
                    // Rerun purging on something that we've already marked as CSAM,
                    // just in case it didn't get run before
                    if purge_blobs(ctx, &select_all_blobs(&media)).await.is_err() {
                        return Outcome::Retry;
                    }
                    report_csam(ctx, &key).await;
                }
                return Outcome::Commit;
            }
        },
        Ok(None) => {
            // Reserve the row in the PENDING state before processing.
            if let Err(err) =
                repository::create_pending(&ctx.db, digest_type, digest_bytes.clone()).await
            {
                if let Some(SqlErr::UniqueConstraintViolation(constraint)) = err.sql_err()
                    && constraint == "processed_content_pkey"
                {
                    // The pending row is already created.
                    //
                    // Since we don't know if another process is currently
                    // processing the message or failed to do so previously we
                    // process the message again.
                } else {
                    tracing::warn!(error = %err, digest = digest_fp(&digest_bytes), "create_pending error");
                    return Outcome::Retry;
                }
            }

            // First pass is PhotoDNA
            match photodna_match(ctx, &images, &videos).await {
                // CSAM matched: copy blobs to quarantine bucket, purge from normal bucket,
                // ready an NCMEC report.
                Ok(true) => {
                    let all_blobs = select_all_blobs(&media);
                    let report = match &ctx.ncmec {
                        Some(ncmec) => {
                            let Ok(quarantined) = quarantine_blobs(ctx, ncmec, &all_blobs).await
                            else {
                                // Retry on every failure until success
                                return Outcome::Retry;
                            };
                            Some(new_ncmec_report(
                                &author_identity,
                                &event_key,
                                created_at_ms,
                                &quarantined,
                            ))
                        }
                        None => None,
                    };
                    if let Err(e) = repository::mark_csam_and_queue_report(
                        &ctx.db,
                        digest_type,
                        digest_bytes.clone(),
                        report,
                    )
                    .await
                    {
                        tracing::error!(error = %e, digest = digest_fp(&digest_bytes), "mark_csam error");
                        return Outcome::Retry;
                    }
                    if let Some(ncmec) = &ctx.ncmec {
                        ncmec.wake.notify_one();
                    }
                    tracing::error!(key = ?key, digest = digest_fp(&digest_bytes), "CSAM match");
                    opentelemetry::global::meter("moderation")
                        .u64_counter("moderation_csam_matches")
                        .build()
                        .add(1, &[]);
                    if purge_blobs(ctx, &all_blobs).await.is_err() {
                        return Outcome::Retry;
                    }
                    report_csam(ctx, &key).await;
                    return Outcome::Commit;
                }
                Ok(false) => {}
                // Retry on error, so that we don't skip the CSAM check.
                Err(()) => return Outcome::Retry,
            }

            // Second pass is Azure
            match moderate(ctx, &content, &images, &videos).await {
                Ok(response) => {
                    if let Err(e) = repository::store_azure_result(
                        &ctx.db,
                        digest_type,
                        digest_bytes.clone(),
                        response.clone(),
                    )
                    .await
                    {
                        tracing::warn!(error = %e, digest = digest_fp(&digest_bytes), "store_azure_result error");
                        return Outcome::Retry;
                    }
                    response
                }
                Err(()) => {
                    if let Err(e) =
                        repository::mark_failed(&ctx.db, digest_type, digest_bytes.clone()).await
                    {
                        tracing::warn!(error = %e, digest = digest_fp(&digest_bytes), "mark_failed error");
                        return Outcome::Retry;
                    }
                    // Azure failed — nothing to label.
                    return Outcome::Commit;
                }
            }
        }
        Err(e) => {
            tracing::warn!(error = %e, digest = digest_fp(&digest_bytes), "get_content error");
            return Outcome::Retry;
        }
    };

    // Confirm a labels event exists for this content. Derive the labels from
    // the Azure result; if any apply, look up whether we have already created
    // the (deterministic) labels content — publish it only if we have not.
    let labels = labels::labels_from_azure(&azure_response);
    if !labels.is_empty() {
        match key.clone() {
            Some(target) => {
                let digest = polycentric::labels_content(&target, &labels).1;
                match repository::created_content_exists(&ctx.ro_db, digest.r#type, digest.value)
                    .await
                {
                    Ok(true) => {
                        tracing::debug!(key = ?key, "labels event already created, skipping")
                    }
                    Ok(false) => {
                        if let Outcome::Retry = publish_labels(ctx, target, labels).await {
                            return Outcome::Retry;
                        }
                    }
                    Err(e) => {
                        tracing::warn!(error = %e, "created_content_exists error");
                        return Outcome::Retry;
                    }
                }
            }
            None => tracing::warn!("cannot publish labels: message had no decodable event key"),
        }
    }

    tracing::info!(
        key = ?key,
        topic = message.topic(),
        partition = message.partition(),
        offset = message.offset(),
        "processed"
    );

    Outcome::Commit
}

/// Publish a labels event for `target` and persist what we created to the
/// moderation DB. Returns `Retry` on any failure (transient, persistence,
/// or a not-ready identity) so the label is never silently dropped.
async fn publish_labels(ctx: &Context, target: EventKey, labels: Vec<String>) -> Outcome {
    let signer = ctx.polycentric.public_key();
    let head = match repository::chain_head(
        &ctx.ro_db,
        collections::LABELS,
        ctx.polycentric.identity(),
        signer.key_type,
        &signer.key,
    )
    .await
    {
        Ok(head) => head,
        Err(e) => {
            tracing::warn!(error = %e, "chain_head error");
            return Outcome::Retry;
        }
    };

    match ctx
        .polycentric
        .publish_labels(target.clone(), labels.clone(), head)
        .await
    {
        Ok(created) => match repository::persist_created(&ctx.db, &created).await {
            Ok(()) => {
                tracing::info!(key = ?target, labels = ?labels, "labels published");
                let meter = opentelemetry::global::meter("moderation");
                for label in &labels {
                    meter
                        .u64_counter("moderation_labels_published")
                        .build()
                        .add(1, &[opentelemetry::KeyValue::new("label", label.clone())]);
                }
                Outcome::Commit
            }
            Err(e) => {
                tracing::warn!(error = %e, "persist_created error");
                Outcome::Retry
            }
        },
        Err(PublishError::NotReady(e)) => {
            tracing::warn!(error = %e, "labels publish not ready, will retry");
            Outcome::Retry
        }
        Err(PublishError::Transient(e)) => {
            tracing::warn!(error = %e, "labels publish failed");
            Outcome::Retry
        }
    }
}

/// If processing a report from a moderator that corresponds to a label,
/// publish that label.
async fn process_moderator_report(
    ctx: &Context,
    author_identity: &str,
    report: &Report,
) -> Outcome {
    match repository::is_moderator(&ctx.ro_db, author_identity).await {
        Ok(true) => {}
        Ok(false) => {
            tracing::debug!(author = author_identity, "report author is not a moderator");
            return Outcome::Commit;
        }
        Err(e) => {
            tracing::warn!(error = %e, author = author_identity, "is_moderator error");
            return Outcome::Retry;
        }
    }

    let Some(label) = labels::label_from_report_category(report.category) else {
        tracing::debug!(
            category = report.category,
            "report category has no label counterpart"
        );
        return Outcome::Commit;
    };

    let Some(reported) = report.event_key.clone() else {
        tracing::warn!("moderator report missing event_key");
        return Outcome::Commit;
    };

    // A report on an identity labels its latest profile update.
    let target = if reported.collection == collections::IDENTITY {
        match ctx.polycentric.latest_profile_key(&reported.identity).await {
            Ok(Some(key)) => key,
            Ok(None) => {
                tracing::info!(
                    identity = reported.identity,
                    "identity has no profile to label"
                );
                return Outcome::Commit;
            }
            Err(e) => {
                tracing::warn!(error = %e, identity = reported.identity, "latest_profile_key error");
                return Outcome::Retry;
            }
        }
    } else {
        reported
    };

    let labels = vec![label.value().to_string()];
    let digest = polycentric::labels_content(&target, &labels).1;
    match repository::created_content_exists(&ctx.ro_db, digest.r#type, digest.value).await {
        Ok(true) => {
            tracing::debug!(key = ?target, "labels event already created, skipping");
            Outcome::Commit
        }
        Ok(false) => publish_labels(ctx, target, labels).await,
        Err(e) => {
            tracing::warn!(error = %e, "created_content_exists error");
            Outcome::Retry
        }
    }
}

/// The NCMEC report row for a CSAM match on the event `key`.
fn new_ncmec_report(
    author_identity: &str,
    key: &EventKey,
    created_at_ms: u64,
    blobs: &[&Blob],
) -> repository::NewNcmecReport {
    let incident_at =
        time::OffsetDateTime::from_unix_timestamp_nanos(i128::from(created_at_ms) * 1_000_000)
            .unwrap_or_else(|_| time::OffsetDateTime::now_utc());
    repository::NewNcmecReport {
        author_identity: author_identity.to_string(),
        event_key: key.encode_to_vec(),
        incident_at,
        media: blobs
            .iter()
            .filter_map(|blob| {
                Some(ReportedMedia {
                    digest: blob.digest.clone()?,
                    mime: blob.mime_type.clone(),
                })
            })
            .collect(),
    }
}

/// Ensure a CHILD_SAFETY report event exists for CSAM `key`. The report records
/// and propagates the violation, but media should be purged before this runs.
async fn report_csam(ctx: &Context, key: &Option<EventKey>) {
    let Some(target) = key.clone() else {
        tracing::error!("cannot report CSAM: message had no decodable event key");
        return;
    };

    // Check if the report already exists
    let additional_info = "PhotoDNA service reported image as CSAM";
    let (_, digest) =
        polycentric::report_content(&target, ReportCategory::ChildSafety, additional_info);
    match repository::created_content_exists(&ctx.ro_db, digest.r#type, digest.value).await {
        Ok(true) => {
            tracing::info!(key = ?key, "CSAM report already created, skipping");
            return;
        }
        Ok(false) => {}
        Err(e) => {
            tracing::error!(error = %e, key = ?key, "created_content_exists error, skipping report");
            return;
        }
    }

    let signer = ctx.polycentric.public_key();
    let head = match repository::chain_head(
        &ctx.ro_db,
        collections::REPORTS,
        ctx.polycentric.identity(),
        signer.key_type,
        &signer.key,
    )
    .await
    {
        Ok(head) => head,
        Err(e) => {
            tracing::error!(error = %e, key = ?key, "chain_head error, skipping report");
            return;
        }
    };

    match ctx
        .polycentric
        .publish_report(
            target.clone(),
            ReportCategory::ChildSafety,
            additional_info.to_string(),
            head,
        )
        .await
    {
        Ok(created) => {
            if let Err(e) = repository::persist_created(&ctx.db, &created).await {
                tracing::warn!(error = %e, key = ?key, "persist_created error");
            }
        }
        Err(PublishError::NotReady(e)) => {
            tracing::error!(error = %e, key = ?key, "report publish not ready, skipping");
        }
        Err(PublishError::Transient(e)) => {
            tracing::error!(error = %e, key = ?key, "report publish failed, skipping");
        }
    }
}

#[cfg(test)]
mod tests {
    use polycentric_common::models::protos_v2::{
        AnimatedImage, ContentDigest, FieldDef, Image, SerializedVerificationSchema,
        VerificationClaim, VideoSet,
    };

    use super::*;

    /// A video set of `(video, thumbnail)` variants, an animated image set
    /// with a transcoded video, one without, and an empty video set.
    fn media_content(blobs: &[Blob; 9]) -> Content {
        let [
            small,
            small_thumb,
            large,
            large_thumb,
            gif,
            transcoded,
            transcoded_thumb,
            bare_gif,
            shared,
        ] = blobs;
        let video = |blob: &Blob, thumbnails: &[&Blob]| Video {
            blob: Some(blob.clone()),
            thumbnails: Some(image_set(thumbnails)),
            ..Default::default()
        };
        let animated = |images| Media {
            media: Some(MediaVariant::AnimatedImageSet(AnimatedImageSet { images })),
        };
        claim_content(
            vec![],
            &[],
            vec![],
            vec![
                Media {
                    media: Some(MediaVariant::VideoSet(VideoSet {
                        videos: vec![
                            video(small, &[small_thumb, shared]),
                            video(large, &[large_thumb, shared]),
                        ],
                    })),
                },
                animated(vec![AnimatedImage {
                    image: Some(image(gif)),
                    transcoded: Some(video(transcoded, &[transcoded_thumb])),
                }]),
                animated(vec![AnimatedImage {
                    image: Some(image(bare_gif)),
                    transcoded: None,
                }]),
                // Empty media carry no blobs.
                Media {
                    media: Some(MediaVariant::VideoSet(VideoSet::default())),
                },
            ],
        )
    }

    fn blob(value: u8) -> Blob {
        Blob {
            digest: Some(ContentDigest {
                r#type: 1,
                value: vec![value],
            }),
            mime_type: "image/png".to_string(),
            size: 1,
        }
    }

    fn image(blob: &Blob) -> Image {
        Image {
            blob: Some(blob.clone()),
            width: 1,
            height: 1,
        }
    }

    fn image_set(blobs: &[&Blob]) -> ImageSet {
        ImageSet {
            images: blobs.iter().map(|blob| image(blob)).collect(),
        }
    }

    fn claim_content(
        fields: Vec<FieldDef>,
        values: &[(&str, &[u8])],
        images: Vec<ImageSet>,
        media: Vec<Media>,
    ) -> Content {
        let schema = VerificationSchema {
            name: "Schema name".to_string(),
            description: "Schema description".to_string(),
            fields,
        };
        #[allow(deprecated)] // Legacy claims still carry images in the deprecated field
        let claim = VerificationClaim {
            schema: Some(SerializedVerificationSchema {
                schema_bytes: schema.encode_to_vec(),
                digest: None,
            }),
            fields: values
                .iter()
                .map(|(key, value)| (key.to_string(), value.to_vec()))
                .collect(),
            images,
            media,
        };
        Content {
            content_body: Some(ContentBody::VerificationClaim(claim)),
        }
    }

    fn field_def(key: &str, kind: FieldKind, description: &str) -> FieldDef {
        FieldDef {
            key: key.to_string(),
            kind: kind as i32,
            description: description.to_string(),
            ..Default::default()
        }
    }

    #[test]
    fn claim_text_joins_schema_texts_and_string_values() {
        let content = claim_content(
            vec![
                field_def("handle", FieldKind::String, "Handle"),
                field_def("age", FieldKind::Int, "Age"),
            ],
            &[("handle", b"some-handle"), ("age", &42i64.to_le_bytes())],
            vec![],
            vec![],
        );

        assert_eq!(
            content_text(&content).as_deref(),
            Some("Schema name\nSchema description\nHandle\nsome-handle\nAge")
        );
    }

    #[test]
    fn claim_text_skips_missing_values() {
        let content = claim_content(
            vec![field_def("handle", FieldKind::String, "Handle")],
            &[],
            vec![],
            vec![],
        );

        assert_eq!(
            content_text(&content).as_deref(),
            Some("Schema name\nSchema description\nHandle")
        );
    }

    #[test]
    fn claim_images_are_scanned() {
        let legacy = blob(1);
        let media = blob(2);
        let content = claim_content(
            vec![],
            &[],
            vec![image_set(&[&legacy])],
            vec![Media {
                media: Some(MediaVariant::ImageSet(image_set(&[&media]))),
            }],
        );

        let (images, videos) = select_moderation_blobs(&content_media(&content));
        assert_eq!(images, vec![&legacy, &media]);
        assert!(videos.is_empty());
    }

    // Following tests double check we're not sending more requests than we need to
    #[test]
    fn moderation_blobs_take_first_variant_and_prefer_transcoded_video() {
        let blobs = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(blob);
        let [
            small,
            small_thumb,
            _,
            _,
            _,
            transcoded,
            transcoded_thumb,
            bare_gif,
            _,
        ] = &blobs;
        let content = media_content(&blobs);

        let (images, videos) = select_moderation_blobs(&content_media(&content));
        assert_eq!(images, vec![small_thumb, transcoded_thumb]);
        assert_eq!(videos, vec![small, transcoded, bare_gif]);
    }

    #[test]
    fn all_blobs_cover_every_variant_once() {
        let blobs = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(blob);
        let content = media_content(&blobs);

        let mut all = select_all_blobs(&content_media(&content));
        all.sort_by_key(|blob| blob.digest.clone().unwrap().value);
        assert_eq!(all, blobs.iter().collect::<Vec<_>>());
    }

    #[test]
    fn moderation_blobs_skip_duplicates() {
        let shared = blob(1);
        let content = claim_content(
            vec![],
            &[],
            vec![image_set(&[&shared])],
            vec![Media {
                media: Some(MediaVariant::ImageSet(image_set(&[&shared]))),
            }],
        );

        let (images, _) = select_moderation_blobs(&content_media(&content));
        assert_eq!(images, vec![&shared]);
    }
}
