//! A bot that scores content with Azure AI Content Safety and reports what
//! it flags to the servers, the way a person would. A server that lists the
//! bot's identity as a moderator acts on its reports.

mod azure;
mod config;
mod content;
mod scoring;

use std::collections::{HashMap, HashSet};
use std::time::Duration;

use azure::{AzureClient, ModerationRequest};
use common_kafka::{BorrowedMessage, Consumer, Message, Offset};
use common_object_store::{ObjectStore, ObjectStoreConfig};
use polycentric_sdk::proto::content::ContentBody;
use polycentric_sdk::proto::{
    Content, Event, EventBundle, EventKey, ListEventsResponse, Report, ReportCategory,
};
use polycentric_sdk::{
    KeyPair, MemoryEventRepository, PolycentricActor, PolycentricClient, SyncStrategy, collections,
};
// Aliased: `Message` above is rdkafka's message trait.
use prost::Message as ProstMessage;
use sha2::{Digest, Sha256};

/// Backoff before a `Retry` message is re-delivered.
const RETRY_BACKOFF: Duration = Duration::from_secs(2);

/// Number of times a message is retried before it is skipped so the
/// partition can make progress.
const MAX_RETRIES: u32 = 5;

/// What every report says, so that a report on a target in a category is
/// the same content each time.
const ADDITIONAL_INFO: &str = "Flagged by automated content scoring";

enum Outcome {
    /// Done. Store the offset so it is committed and not redelivered.
    Commit,
    /// Transient failure: re-deliver and retry, up to [`MAX_RETRIES`].
    Retry,
}

struct Bot {
    azure: AzureClient,
    blobs: ObjectStore,
    actor: PolycentricActor,
    /// Digests of the reports filed so far, to not file one twice.
    reported: HashSet<Vec<u8>>,
    /// Whether a created report has yet to reach a server.
    unsent: bool,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Load .env before anything reads the environment.
    common_dotenv::load(".env");
    let config = config::init()?;

    common_telemetry::init();
    common_telemetry::init_metrics("moderation-bot");

    let client = PolycentricClient::new(MemoryEventRepository::default());
    let key_pair = KeyPair::from_seed_hex(&config.signing_key)?;
    let actor = client
        .actor(&config.identity, key_pair, config.servers.clone())
        .await?;

    // Our identity chain and the reports filed before this start, without
    // which the next report could not continue the chain.
    while let Err(error) = actor.sync(SyncStrategy::Pull).await {
        tracing::warn!(%error, "could not pull the bot's events, retrying");
        tokio::time::sleep(RETRY_BACKOFF).await;
    }
    let reports = client
        .core
        .list_valid_events(config.identity.clone(), collections::REPORTS)?;
    let reported: HashSet<Vec<u8>> = ListEventsResponse::decode(reports.as_slice())?
        .event_bundles
        .into_iter()
        .filter_map(|bundle| {
            Some(Sha256::digest(bundle.serialized_content?.content_bytes).to_vec())
        })
        .collect();
    tracing::info!(
        identity = config.identity,
        reports = reported.len(),
        "ready"
    );

    let mut bot = Bot {
        azure: AzureClient::new(
            &config.azure_endpoint,
            &config.azure_key,
            &config.azure_api_version,
            &config.azure_multimodal_api_version,
        ),
        blobs: ObjectStore::new(ObjectStoreConfig::from_env()?).await,
        actor,
        reported,
        unsent: false,
    };

    // Listen to a Kafka topic of all events.
    let consumer = common_kafka::build_consumer("moderation-bot", &["events"]);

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
        let mut retry = matches!(bot.process(&message).await, Outcome::Retry);
        if retry {
            let failures = attempts.entry(coord).or_insert(0);
            *failures += 1;
            if *failures > MAX_RETRIES {
                tracing::error!(
                    partition = coord.0,
                    offset = coord.1,
                    "message failed repeatedly; skipping"
                );
                retry = false;
            }
        }

        if retry {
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
        } else {
            attempts.remove(&coord);
            if let Err(e) = consumer.store_offset_from_message(&message) {
                tracing::warn!(error = %e, "failed to store offset");
            }
        }
    }
}

impl Bot {
    /// Score the content of one consumed event, and report what is flagged.
    async fn process(&mut self, message: &BorrowedMessage<'_>) -> Outcome {
        // The payload is a protobuf EventBundle (see the server's
        // put_events Kafka publish).
        let Some((target, content)) = message.payload().and_then(decode) else {
            return Outcome::Commit;
        };
        // Nothing of ours is worth scoring.
        if target.identity == self.actor.identity() {
            return Outcome::Commit;
        }
        let text = content::content_text(&content);
        let images = self.fetch_images(&content).await;
        if text.is_none() && images.is_empty() {
            return Outcome::Commit;
        }

        let Ok(response) = self.score(text.as_deref(), &images).await else {
            return Outcome::Retry;
        };
        for category in scoring::report_categories(&response) {
            if let Err(error) = self.report(&target, category).await {
                tracing::warn!(%error, key = ?target, "failed to create report");
                return Outcome::Retry;
            }
        }
        self.push().await
    }

    /// Fetch the bytes of every image referenced by the content. Images
    /// that fail to fetch are skipped (logged).
    async fn fetch_images(&self, content: &Content) -> Vec<Vec<u8>> {
        let mut images = Vec::new();
        for (digest, _mime) in content::image_blobs(content) {
            match self.blobs.read_blob(digest).await {
                Ok(bytes) => images.push(bytes),
                Err(e) => tracing::warn!(error = %e, "failed to fetch image blob"),
            }
        }
        images
    }

    /// Run the content through Azure and return its raw responses. Every
    /// image is scanned (with the text when present).
    async fn score(&self, text: Option<&str>, images: &[Vec<u8>]) -> Result<serde_json::Value, ()> {
        // Azure rejects text over 10k characters, or 1k when sent with an
        // image, so we clip the rest.
        let max_text_chars = if images.is_empty() { 10_000 } else { 1_000 };
        let text = text.map(|text| text.chars().take(max_text_chars).collect::<String>());

        let analyze = |request| async {
            self.azure.analyze(request).await.map_err(|e| {
                tracing::warn!(error = %e, "azure analyze error");
            })
        };

        let mut image_results = Vec::with_capacity(images.len());
        for image in images {
            if let Some(request) = ModerationRequest::from_parts(text.as_deref(), Some(image)) {
                image_results.push(analyze(request).await?);
            }
        }
        // With no images, analyze the text on its own (if any).
        let text_result = match ModerationRequest::from_parts(text.as_deref(), None) {
            Some(request) if images.is_empty() => Some(analyze(request).await?),
            _ => None,
        };

        Ok(serde_json::json!({
            "text": text_result,
            "images": image_results,
        }))
    }

    /// Create a report on `target`, unless it was reported in `category`
    /// before.
    async fn report(
        &mut self,
        target: &EventKey,
        category: ReportCategory,
    ) -> Result<(), polycentric_sdk::Error> {
        let content = Content {
            content_body: Some(ContentBody::Report(Report {
                event_key: Some(target.clone()),
                category: category as i32,
                additional_info: ADDITIONAL_INFO.to_string(),
            })),
        };
        let digest = Sha256::digest(content.encode_to_vec()).to_vec();
        if self.reported.contains(&digest) {
            return Ok(());
        }
        self.actor
            .create_event(collections::REPORTS, &content)
            .await?;
        self.reported.insert(digest);
        self.unsent = true;
        tracing::info!(key = ?target, ?category, "reported");
        Ok(())
    }

    /// Push the reports no server has yet. One server taking them is
    /// enough to move on: later pushes bring the others up to date.
    async fn push(&mut self) -> Outcome {
        if !self.unsent {
            return Outcome::Commit;
        }
        let results = match self.actor.sync(SyncStrategy::Push).await {
            Ok(results) => results,
            Err(error) => {
                tracing::warn!(%error, "failed to push reports");
                return Outcome::Retry;
            }
        };
        for result in results.iter().filter(|result| !result.is_ok()) {
            tracing::warn!(
                server = result.server,
                error = result.error,
                rejected = result.event_issues.len(),
                "server did not take every report"
            );
        }
        if results.iter().any(|result| result.is_ok()) {
            self.unsent = false;
            Outcome::Commit
        } else {
            Outcome::Retry
        }
    }
}

/// The key and content of the event in a serialized `EventBundle`. `None`
/// when it carries no content or cannot be interpreted.
fn decode(payload: &[u8]) -> Option<(EventKey, Content)> {
    let bundle = EventBundle::decode(payload).ok()?;
    let event = Event::decode(bundle.signed_event?.event_bytes.as_slice()).ok()?;
    let content = Content::decode(bundle.serialized_content?.content_bytes.as_slice()).ok()?;
    Some((event.key?, content))
}
