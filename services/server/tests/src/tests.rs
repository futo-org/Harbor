use std::borrow::Cow;
use std::cmp::min;
use std::mem::take;
use std::sync::Once;
use std::time::SystemTime;

use ed25519_dalek::{Signer, SigningKey};
use polycentric_common::jwt::mint_jwt;
use polycentric_common::merkle;
use polycentric_common::models::protos_v2::attributed_to::To;
use polycentric_common::models::protos_v2::calendar_service_client::CalendarServiceClient;
use polycentric_common::models::protos_v2::content::ContentBody;
use polycentric_common::models::protos_v2::content_service_client::ContentServiceClient;
use polycentric_common::models::protos_v2::event_sync_service_client::EventSyncServiceClient;
use polycentric_common::models::protos_v2::feeds_service_client::FeedsServiceClient;
use polycentric_common::models::protos_v2::graph_service_client::GraphServiceClient;
use polycentric_common::models::protos_v2::identity_service_client::IdentityServiceClient;
use polycentric_common::models::protos_v2::notification_service_client::NotificationServiceClient;
use polycentric_common::models::protos_v2::pairing_service_client::PairingServiceClient;
use polycentric_common::models::protos_v2::profile_service_client::ProfileServiceClient;
use polycentric_common::models::protos_v2::search_service_client::SearchServiceClient;
use polycentric_common::models::protos_v2::verifications_service_client::VerificationsServiceClient;
use polycentric_common::models::protos_v2::*;
use prost::Message;
use rand::distr::{Alphabetic, Distribution, SampleString, StandardUniform};
use rand::{Rng, RngExt};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use tokio::sync::{Mutex, MutexGuard};

mod banning;
mod blobs;
mod calendar;
mod deleting;
mod event_sync;
mod feeds;
mod graph;
mod heads;
mod notifications;
mod pairing;
mod reactions;
mod search_posts;
mod search_users;
mod traces;
mod verifications;

/// gRPC server address. Override with `HARBOR_TEST_SERVER` env var.
pub fn grpc_addr() -> String {
    std::env::var("HARBOR_TEST_SERVER")
        .unwrap_or_else(|_| "http://localhost:3000".to_string())
}

/// JWT auth token audience.
fn audience() -> String {
    match std::env::var("HARBOR_ALLOW_HOSTS") {
        Ok(hosts) => hosts
            .split(',')
            .map(str::trim)
            .filter(|host| !host.is_empty())
            .next()
            .expect("invalid HARBOR_ALLOW_HOSTS")
            .to_owned(),
        Err(_) => std::env::var("HARBOR_SERVER_NAME")
            .unwrap_or_else(|_| "http://localhost:3000".to_string()),
    }
}

pub const COLLECTION_IDENTITY: i32 = 1;
pub const COLLECTION_FEED: i32 = 2;
pub const COLLECTION_PROFILE_UPDATE: i32 = 3;
pub const COLLECTION_INTERACTIONS: i32 = 4;
pub const COLLECTION_SOCIAL_GRAPH: i32 = 5;
pub const COLLECTION_REPORTS: i32 = 6;
pub const COLLECTION_LABELS: i32 = 7;
pub const COLLECTION_VERIFICATIONS: i32 = 8;
pub const COLLECTION_CALENDAR: i32 = 9;
pub const COLLECTION_MAX: i32 = COLLECTION_CALENDAR;

pub fn sha256(data: &[u8]) -> Vec<u8> {
    Sha256::digest(data).to_vec()
}

pub fn random_string() -> String {
    SampleString::sample_string(&Alphabetic, &mut rand::rng(), 20)
}

/// Random string that isn't stemmed.
pub fn random_unstemmed_string() -> String {
    struct Unstemmed;

    impl Distribution<u8> for Unstemmed {
        fn sample<R: Rng + ?Sized>(&self, rng: &mut R) -> u8 {
            const RANGE: u8 = 26 + 26;
            let offset = rng.random_range(0..RANGE) + b'A';
            let byte = offset + (offset > b'Z') as u8 * (b'a' - b'Z' - 1);
            match byte {
                b @ (
                    b'a' | b'e' | b'i' | b'o' | b'u' | b's' | b'y' |
                    // Uppercase:
                    b'A' | b'E' | b'I' | b'O' | b'U' | b'S' | b'Y'
                ) => b + 1,
                b => b,
            }
        }
    }

    impl SampleString for Unstemmed {
        fn append_string<R: Rng + ?Sized>(
            &self,
            rng: &mut R,
            string: &mut String,
            len: usize,
        ) {
            // SAFETY: we only add ASCII, which is valid UTF-8.
            unsafe {
                let v = string.as_mut_vec();
                v.reserve(len);
                v.extend(self.sample_iter(rng).take(len));
            }
        }
    }

    SampleString::sample_string(&Unstemmed, &mut rand::rng(), 20)
}

pub fn random_blob() -> Vec<u8> {
    let mut rng = rand::rng();
    StandardUniform.sample_iter(&mut rng).take(32).collect()
}

pub fn repeated_string(n: usize, s: &str, separator: &str) -> String {
    let mut result = String::new();
    for _ in 0..n {
        result.push_str(s);
        result.push_str(separator);
    }
    if !result.is_empty() {
        result.truncate(result.len() - separator.len()); // Remove last separator.
    }
    result
}

pub async fn connect_event_sync()
-> EventSyncServiceClient<tonic::transport::Channel> {
    EventSyncServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub async fn connect_feeds() -> FeedsServiceClient<tonic::transport::Channel> {
    FeedsServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub async fn connect_profile() -> ProfileServiceClient<tonic::transport::Channel>
{
    ProfileServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub async fn search_service() -> SearchServiceClient<tonic::transport::Channel>
{
    SearchServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub async fn graph_service() -> GraphServiceClient<tonic::transport::Channel> {
    GraphServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub async fn identity_service()
-> IdentityServiceClient<tonic::transport::Channel> {
    IdentityServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub async fn calendar_service()
-> CalendarServiceClient<tonic::transport::Channel> {
    CalendarServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub async fn verifications_service()
-> VerificationsServiceClient<tonic::transport::Channel> {
    VerificationsServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub async fn content_service() -> ContentServiceClient<tonic::transport::Channel>
{
    ContentServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub async fn pairing_service() -> PairingServiceClient<tonic::transport::Channel>
{
    PairingServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub async fn notification_service()
-> NotificationServiceClient<tonic::transport::Channel> {
    NotificationServiceClient::connect(grpc_addr())
        .await
        .expect("failed to connect to gRPC server")
}

pub fn generate_signing_key() -> SigningKey {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("OS random number generator failed");
    SigningKey::from_bytes(&bytes)
}

pub fn signing_key(key: &str) -> SigningKey {
    let mut bytes = [0u8; 32];
    let len = min(bytes.len(), key.len());
    bytes[..len].copy_from_slice(&key.as_bytes()[..len]);
    SigningKey::from_bytes(&bytes)
}

pub fn public_key_of(key: &SigningKey) -> PublicKey {
    PublicKey {
        key_type: KeyType::Ed25519.into(),
        key: key.verifying_key().as_bytes().to_vec(),
    }
}

fn content_with_digest(content: Content) -> (Vec<u8>, ContentDigest) {
    let bytes = prost::Message::encode_to_vec(&content);
    let digest = content_digest(&bytes);
    (bytes, digest)
}

fn content_digest(content: &[u8]) -> ContentDigest {
    ContentDigest {
        r#type: ContentDigestType::Sha256.into(),
        value: sha256(content),
    }
}

fn sign(signing_key: &SigningKey, event: Event) -> SignedEvent {
    let event_bytes = prost::Message::encode_to_vec(&event);
    let signature = signing_key.sign(&event_bytes).to_bytes().to_vec();
    SignedEvent {
        signature,
        event_bytes,
    }
}

#[derive(Debug)]
pub struct TestClient {
    key: SigningKey,
    identity: String,
    event_sync_client: EventSyncServiceClient<tonic::transport::Channel>,
    pending: Vec<EventBundle>,
    identity_sequence: Sequence,
    collection_sequences: [Sequence; COLLECTION_MAX as usize + 1], // 1-indexed.
}

#[derive(Debug)]
struct Sequence(u64);

impl Sequence {
    const fn new() -> Sequence {
        Sequence(1)
    }

    fn next(&mut self) -> u64 {
        let val = self.0;
        self.0 += 1;
        val
    }
}

impl TestClient {
    pub async fn new() -> TestClient {
        let key = generate_signing_key();
        TestClient::new_with_identity(key).await
    }

    /// Create a client for the trusted moderator.
    pub async fn trusted_moderator() -> (TestClient, MutexGuard<'static, bool>)
    {
        // Mutex to ensure that we only use one moderator concurrently,
        // otherwise the various sequences get messed up causing test failures.
        //
        // Boolean indicates if the indentity event has to be submitted or not.
        static ONE_MODERATOR: Mutex<bool> = Mutex::const_new(true);

        let mut guard = ONE_MODERATOR.lock().await;

        let seed = sha256(b"polycentric-test-moderator-seed-2026");
        let mut bytes = [0u8; 32];
        bytes.copy_from_slice(&seed[..32]);
        let key = SigningKey::from_bytes(&bytes);

        let mut client = TestClient::new_with_identity(key).await;

        if *guard {
            // We keep the indentity creation events.
            *guard = false;
        } else {
            // Identity events already stored.
            client.pending.clear();
        }

        // Quick way to create a unique sequence value.
        let now = current_timestamp();
        for collection_sequence in &mut client.collection_sequences {
            collection_sequence.0 = now;
        }

        (client, guard)
    }

    async fn new_with_identity(key: SigningKey) -> TestClient {
        let event_sync_client = connect_event_sync().await;
        let identity = Identity {
            rotation_keys: vec![public_key_of(&key)],
            signing_keys: vec![],
            revocation_bounds: vec![],
            servers: None,
            recovery_key: None,
            recovery_signature: None,
        };
        let mut client = TestClient {
            key,
            identity: identity.derive_hex_key(),
            event_sync_client,
            pending: Vec::new(),
            identity_sequence: Sequence::new(),
            collection_sequences: [const { Sequence::new() }; _],
        };
        client.set_identity(identity, current_timestamp());
        client
    }

    pub fn identity(&self) -> &str {
        &self.identity
    }

    pub fn public_key(&self) -> PublicKey {
        public_key_of(&self.key)
    }

    pub fn event_sync_client(
        &mut self,
    ) -> &mut EventSyncServiceClient<tonic::transport::Channel> {
        &mut self.event_sync_client
    }

    // All these methods push an event bundle to the list of pending events to
    // sync. `submit_events` submits all the events to the server.

    pub fn set_identity(
        &mut self,
        identity: Identity,
        created_at: u64,
    ) -> Vec<u8> {
        self.push_event_bundle(ContentBody::Identity(identity), created_at)
    }

    pub fn second_identity(&mut self, created_at: u64) -> Vec<u8> {
        self.set_identity(
            Identity {
                rotation_keys: vec![public_key_of(&self.key)],
                signing_keys: vec![],
                revocation_bounds: vec![],
                servers: Some(ServerList {
                    urls: vec![audience()],
                }),
                recovery_key: None,
                recovery_signature: None,
            },
            created_at,
        )
    }

    pub fn profile_update(
        &mut self,
        update: ProfileUpdate,
        created_at: u64,
    ) -> Vec<u8> {
        self.push_event_bundle(ContentBody::ProfileUpdate(update), created_at)
    }

    pub fn post(&mut self, post: Post, created_at: u64) -> Vec<u8> {
        self.push_event_bundle(ContentBody::Post(post), created_at)
    }

    pub fn post_text(&mut self, text: &str, created_at: u64) -> Vec<u8> {
        let post = Post {
            text: text.to_owned(),
            ..Default::default()
        };
        self.post(post, created_at)
    }

    pub fn quote(
        &mut self,
        post: EventKey,
        text: &str,
        created_at: u64,
    ) -> Vec<u8> {
        let post = Post {
            text: text.to_owned(),
            quote: Some(post),
            ..Default::default()
        };
        self.post(post, created_at)
    }

    pub fn reply(
        &mut self,
        post: EventKey,
        text: &str,
        created_at: u64,
    ) -> Vec<u8> {
        let post = Post {
            text: text.to_owned(),
            reply: Some(PostReply {
                root: Some(post.clone()),
                parent: Some(post),
            }),
            ..Default::default()
        };
        self.post(post, created_at)
    }

    pub fn label(&mut self, labels: Labels, created_at: u64) -> Vec<u8> {
        self.push_event_bundle(ContentBody::Labels(labels), created_at)
    }

    pub fn label_key(
        &mut self,
        on: EventKey,
        labels: Vec<String>,
        created_at: u64,
    ) -> Vec<u8> {
        self.label(
            Labels {
                event_key: Some(on),
                label_values: labels,
            },
            created_at,
        )
    }

    pub fn follow(&mut self, follow: Follow, created_at: u64) -> Vec<u8> {
        self.push_event_bundle(ContentBody::Follow(follow), created_at)
    }

    pub fn follow_identity(
        &mut self,
        identity: String,
        created_at: u64,
    ) -> Vec<u8> {
        self.follow(Follow { identity }, created_at)
    }

    /// Rotate to a new key, revoking the current one with its latest pending
    /// event in `collection` as the head.
    pub fn revoke_key(&mut self, collection: i32, created_at: u64) -> Vec<u8> {
        let events = self.pending.iter().filter_map(|b| {
            let e = b.signed_event.as_ref()?;
            let key = Event::decode(&*e.event_bytes).ok()?.key?;
            (key.collection == collection)
                .then_some((&*e.event_bytes, &*e.signature))
        });
        let mut signatures = merkle::canonical_signatures(events);
        let head = signatures.pop().expect("no events to revoke");
        let key = generate_signing_key();
        let identity = Identity {
            rotation_keys: vec![public_key_of(&key)],
            signing_keys: vec![],
            revocation_bounds: vec![make_revocation_bound(
                &self.key,
                collection,
                head,
                merkle_root(&signatures),
                signatures.len() as u64,
            )],
            servers: None,
            recovery_key: None,
            recovery_signature: None,
        };
        let signature = self.set_identity(identity, created_at);
        self.key = key;
        signature
    }

    pub fn block(&mut self, block: Block, created_at: u64) -> Vec<u8> {
        self.push_event_bundle(ContentBody::Block(block), created_at)
    }

    pub fn block_identity(
        &mut self,
        identity: String,
        created_at: u64,
    ) -> Vec<u8> {
        self.block(Block { identity }, created_at)
    }

    pub fn react(&mut self, reaction: Reaction, created_at: u64) -> Vec<u8> {
        self.push_event_bundle(ContentBody::Reaction(reaction), created_at)
    }

    pub fn thumbs_up(&mut self, on: EventKey, created_at: u64) -> Vec<u8> {
        self.react(
            Reaction {
                event_key: Some(on),
                emoji: Some("👍".to_owned()),
                positive: true,
            },
            created_at,
        )
    }

    pub fn thumbs_down(&mut self, on: EventKey, created_at: u64) -> Vec<u8> {
        self.react(
            Reaction {
                event_key: Some(on),
                emoji: Some("👎".to_owned()),
                positive: false,
            },
            created_at,
        )
    }

    pub fn attributed_to_react(
        &mut self,
        reaction: AttributedToReaction,
        created_at: u64,
    ) -> Vec<u8> {
        self.push_event_bundle(
            ContentBody::AttributedToReaction(reaction),
            created_at,
        )
    }

    pub fn thumbs_up_to(&mut self, url: &str, created_at: u64) -> Vec<u8> {
        self.attributed_to_react(
            AttributedToReaction {
                attributed_to: Some(AttributedTo {
                    to: Some(To::Link(Link {
                        title: format!("{url} title"),
                        description: None,
                        image: None,
                        url: url.to_owned(),
                    })),
                }),
                emoji: Some("👍".to_owned()),
                positive: true,
            },
            created_at,
        )
    }

    pub fn thumbs_down_to(&mut self, url: &str, created_at: u64) -> Vec<u8> {
        self.attributed_to_react(
            AttributedToReaction {
                attributed_to: Some(AttributedTo {
                    to: Some(To::Link(Link {
                        title: format!("{url} title"),
                        description: None,
                        image: None,
                        url: url.to_owned(),
                    })),
                }),
                emoji: Some("👎".to_owned()),
                positive: false,
            },
            created_at,
        )
    }

    pub fn repost(&mut self, repost: Repost, created_at: u64) -> Vec<u8> {
        self.push_event_bundle(ContentBody::Repost(repost), created_at)
    }

    pub fn repost_key(
        &mut self,
        event_key: EventKey,
        created_at: u64,
    ) -> Vec<u8> {
        let repost = Repost {
            post: Some(event_key),
        };
        self.repost(repost, created_at)
    }

    pub fn delete(&mut self, delete: Delete, created_at: u64) -> Vec<u8> {
        self.push_event_bundle(ContentBody::Delete(delete), created_at)
    }

    pub fn delete_key(
        &mut self,
        event_key: EventKey,
        created_at: u64,
    ) -> Vec<u8> {
        let delete = Delete {
            event_key: Some(event_key),
        };
        self.delete(delete, created_at)
    }

    pub fn verification_claim(
        &mut self,
        claim: VerificationClaim,
        created_at: u64,
    ) -> Vec<u8> {
        self.push_event_bundle(
            ContentBody::VerificationClaim(claim),
            created_at,
        )
    }

    pub fn github_verification_claim(
        &mut self,
        login: &str,
        created_at: u64,
    ) -> Vec<u8> {
        let claim = github_verification_claim(login);
        self.verification_claim(claim, created_at)
    }

    pub fn verification_verify(
        &mut self,
        verify: VerificationVerify,
        created_at: u64,
    ) -> Vec<u8> {
        self.push_event_bundle(
            ContentBody::VerificationVerify(verify),
            created_at,
        )
    }

    pub fn verification_verify_key(
        &mut self,
        event_key: EventKey,
        created_at: u64,
    ) -> Vec<u8> {
        self.verification_verify(
            VerificationVerify {
                claim_event_key: Some(event_key),
            },
            created_at,
        )
    }

    pub fn verification_target(
        &mut self,
        target: VerificationTarget,
        created_at: u64,
    ) -> Vec<u8> {
        self.push_event_bundle(
            ContentBody::VerificationTarget(target),
            created_at,
        )
    }

    pub fn calendar_event(
        &mut self,
        event: CalendarEvent,
        created_at: u64,
    ) -> Vec<u8> {
        self.push_event_bundle(ContentBody::CalendarEvent(event), created_at)
    }

    /// One hour event. Negative `starts_in_hours` is in the past
    pub fn calendar_event_titled(
        &mut self,
        title: &str,
        starts_in_hours: i64,
        created_at: u64,
    ) -> Vec<u8> {
        const HOUR_MS: i64 = 60 * 60 * 1000;
        let start_at = current_timestamp()
            .checked_add_signed(starts_in_hours * HOUR_MS)
            .unwrap();
        let event = CalendarEvent {
            id: random_string(),
            title: title.to_owned(),
            description: None,
            start_at,
            end_at: Some(start_at + HOUR_MS as u64),
            location: None,
            labels: Vec::new(),
            all_day: false,
            image: None,
            timezone: None,
            hosts: Vec::new(),
        };
        self.calendar_event(event, created_at)
    }

    pub fn rsvp(
        &mut self,
        to: EventKey,
        status: CalendarEventRsvpStatus,
        created_at: u64,
    ) -> Vec<u8> {
        let rsvp = CalendarEventRsvp {
            event_key: Some(to),
            status: status as i32,
        };
        self.push_event_bundle(ContentBody::CalendarEventRsvp(rsvp), created_at)
    }

    pub async fn delete_self(&self) {
        let request = self.request_with_auth(DeleteIdentityRequest {});
        identity_service()
            .await
            .delete_identity(request)
            .await
            .unwrap();
    }

    #[track_caller]
    pub fn get_last_event_key(&self) -> EventKey {
        bundle_key(&self.pending.last().expect("no pending events"))
    }

    pub fn get_last_event_bundle(&self) -> EventBundle {
        self.pending.last().expect("no pending events").clone()
    }

    /// Take the pending events to submit them by hand.
    pub fn take_pending_events(&mut self) -> Vec<EventBundle> {
        take(&mut self.pending)
    }

    fn push_event_bundle(
        &mut self,
        body: ContentBody,
        created_at: u64,
    ) -> Vec<u8> {
        let collection = match &body {
            ContentBody::Post(_) | ContentBody::Repost(_) => COLLECTION_FEED,
            ContentBody::Delete(delete) => {
                delete.event_key.as_ref().map_or(0, |k| k.collection)
            }
            ContentBody::Follow(_) | ContentBody::Block(_) => {
                COLLECTION_SOCIAL_GRAPH
            }
            ContentBody::Reaction(_) | ContentBody::AttributedToReaction(_) => {
                COLLECTION_INTERACTIONS
            }
            ContentBody::ProfileUpdate(_) => COLLECTION_PROFILE_UPDATE,
            ContentBody::Identity(_) => COLLECTION_IDENTITY,
            ContentBody::Report(_) => COLLECTION_REPORTS,
            ContentBody::Labels(_) => COLLECTION_LABELS,
            ContentBody::VerificationClaim(_)
            | ContentBody::VerificationVerify(_)
            | ContentBody::VerificationTarget(_) => COLLECTION_VERIFICATIONS,
            ContentBody::CalendarEvent(_)
            | ContentBody::CalendarEventRsvp(_) => COLLECTION_CALENDAR,
        };
        let content = Content {
            content_body: Some(body),
        };
        let (content_bytes, digest) = content_with_digest(content);
        let event = self.make_event(
            collection,
            self.previous_signature(),
            self.previous_root(),
            digest,
            created_at,
        );
        self.push_event_bundle2(event, content_bytes)
    }

    fn previous_signature(&self) -> Vec<u8> {
        self.pending
            .last()
            .and_then(|bundle| bundle.signed_event.as_ref())
            .map(|event| event.signature.clone())
            .unwrap_or_else(Vec::new)
    }

    fn previous_root(&self) -> Vec<u8> {
        let canonical = self
            .pending
            .iter()
            .filter_map(|bundle| match bundle.signed_event.as_ref() {
                Some(event) => Some(event.signature.clone()),
                None => None,
            })
            .collect::<Vec<_>>();
        merkle_root(&canonical)
    }

    fn push_event_bundle2(
        &mut self,
        event: Event,
        content_bytes: Vec<u8>,
    ) -> Vec<u8> {
        let event_bundle = bundle(sign(&self.key, event), content_bytes);
        let signature = bundle_signature(&event_bundle);
        self.pending.push(event_bundle);
        signature
    }

    fn make_event(
        &mut self,
        collection: i32,
        previous_signature: Vec<u8>,
        previous_root: Vec<u8>,
        digest: ContentDigest,
        created_at: u64,
    ) -> Event {
        make_event(
            collection,
            &self.identity,
            &self.key,
            self.collection_sequences[collection as usize].next(),
            self.identity_sequence.next(),
            // TODO: this seems always acceptable?
            VectorClock { sequence: vec![1] },
            previous_signature,
            previous_root,
            digest,
            created_at,
        )
    }

    /// Submit all pending events.
    pub async fn submit_events(&mut self) {
        if let Err(errors) = self.try_submit_events().await {
            let SubmitErrors { errors, warnings } = errors;
            let n = errors.len();
            for (n, err) in errors.iter().enumerate() {
                eprintln!("Error {}:", n + 1);
                eprintln!("Error in {:?}", err.bundle);
                eprintln!("Error: {}", err.message);
            }

            let m = warnings.len();
            for (n, err) in warnings.iter().enumerate() {
                eprintln!("Warning {}:", n + 1);
                eprintln!("Warning in {:?}", err.bundle);
                eprintln!("Warning: {}", err.message);
            }

            panic!("{n} unexpected error(s) and {m} unexpected warning(s)");
        }
    }

    pub async fn try_submit_events(&mut self) -> Result<(), SubmitErrors> {
        let event_bundles = take(&mut self.pending);
        if event_bundles.is_empty() {
            return Ok(());
        }

        let response = self
            .event_sync_client
            .put_events(as_identity(
                &self.identity,
                &self.key,
                PutEventsRequest {
                    event_bundles: event_bundles.clone(),
                },
            ))
            .await
            .expect("put_events failed")
            .into_inner();

        if response.errors.is_empty() && response.warnings.is_empty() {
            Ok(())
        } else {
            let map_err = |err: PutEventError| {
                let idx = err.event_bundle_index as usize;
                let bundle = event_bundles[idx].clone();
                SubmitError {
                    message: err.message,
                    bundle_index: idx,
                    bundle,
                }
            };
            Err(SubmitErrors {
                errors: response.errors.into_iter().map(map_err).collect(),
                warnings: response.warnings.into_iter().map(map_err).collect(),
            })
        }
    }

    /// Also see [`TestClient::request_with_auth`].
    pub fn create_auth_token(&self) -> String {
        auth_token(&self.identity, &self.key)
    }

    /// Wrap `request` with authorisation of the client.
    pub fn request_with_auth<T>(&self, request: T) -> tonic::Request<T> {
        let auth_token = self.create_auth_token();
        let mut request = tonic::Request::new(request);
        request
            .metadata_mut()
            .insert("authorization", auth_token.try_into().unwrap());
        request
    }

    pub fn signing_key(&self) -> &SigningKey {
        &self.key
    }
}

/// An `authorization` header value for `identity`, signed by `key`.
pub fn auth_token(identity: &str, key: &SigningKey) -> String {
    let now = SystemTime::UNIX_EPOCH.elapsed().unwrap().as_secs();
    let token = mint_jwt(key, identity, &audience(), now, 24 * 60 * 60);
    format!("Bearer {token}")
}

/// `message` as a request authenticated as `identity` with `key`.
pub fn as_identity<T>(
    identity: &str,
    key: &SigningKey,
    message: T,
) -> tonic::Request<T> {
    let mut request = tonic::Request::new(message);
    request
        .metadata_mut()
        .insert("authorization", auth_token(identity, key).parse().unwrap());
    request
}

fn github_verification_claim(login: &str) -> VerificationClaim {
    let schema = github_verification_schema();
    let schema_bytes = prost::Message::encode_to_vec(&schema);
    let schema_digest = content_digest(&schema_bytes);
    let schema = SerializedVerificationSchema {
        schema_bytes,
        digest: Some(schema_digest),
    };

    let mut fields = HashMap::new();
    fields.insert("login".to_owned(), login.as_bytes().to_vec());

    VerificationClaim {
        schema: Some(schema),
        fields,
        ..Default::default()
    }
}

fn github_verification_schema() -> VerificationSchema {
    VerificationSchema {
        name: "GitHub Verification".to_owned(),
        description: String::new(),
        fields: vec![FieldDef {
            key: "login".to_owned(),
            kind: FieldKind::String as i32,
            format: None,
            required: true,
            description: "Login".to_owned(),
            regex: None,
            max_len: None,
        }],
    }
}

impl Drop for TestClient {
    fn drop(&mut self) {
        const MSG: &str = "Unsubmitted events in TestClient, call submit_events to submit them";
        if !self.pending.is_empty() {
            if !std::thread::panicking() {
                panic!("{}", MSG);
            } else {
                eprintln!("{}", MSG);
            }
        }
    }
}

pub fn current_timestamp() -> u64 {
    SystemTime::UNIX_EPOCH.elapsed().unwrap().as_millis() as u64
}

#[derive(Debug)]
pub struct SubmitErrors {
    errors: Vec<SubmitError>,
    warnings: Vec<SubmitError>,
}

#[derive(Debug)]
pub struct SubmitError {
    message: String,
    bundle_index: usize,
    bundle: EventBundle,
}

#[derive(Clone, Debug)]
pub struct ExpectEvent<'a> {
    key: EventKey,
    kind: ExpectEventKind<'a>,
}

#[derive(Clone, Debug)]
pub enum ExpectEventKind<'a> {
    Post {
        text: Cow<'a, str>,
        quote: Option<EventKey>,
        reply: Option<PostReply>,
        // TODO: add other fields as needed.
    },
    Repost {
        post: EventKey,
    },
    ProfileUpdate {
        name: Option<String>,
        description: Option<String>,
        alias: Option<String>,
        // TODO: add other fields as needed.
    },
    VerificationClaim {
        schema: VerificationSchema,
        fields: HashMap<&'a str, &'a str>,
    },
}

pub fn expect_events(got: &[EventBundle], expected: &[ExpectEvent<'_>]) {
    eprintln!("Got events: {:#?}", got);
    eprintln!("Expected events: {:#?}", expected);
    assert_eq!(got.len(), expected.len());
    for (got, expected) in got.iter().zip(expected) {
        let event =
            Event::decode(&*got.signed_event.as_ref().unwrap().event_bytes)
                .unwrap();

        assert_eq!(event.key.as_ref(), Some(&expected.key));

        let content = Content::decode(
            &*got.serialized_content.as_ref().unwrap().content_bytes,
        )
        .unwrap();
        let content = content.content_body.as_ref().unwrap();

        match (content, &expected.kind) {
            (
                ContentBody::Post(post),
                ExpectEventKind::Post { text, quote, reply },
            ) => {
                assert_eq!(post.text, *text);
                assert_eq!(post.quote.as_ref(), quote.as_ref());
                assert_eq!(post.reply.as_ref(), reply.as_ref());
            }
            (ContentBody::Repost(repost), ExpectEventKind::Repost { post }) => {
                let got = repost.post.as_ref().expect("repost is missing key");
                assert_eq!(got, post);
            }
            (
                ContentBody::ProfileUpdate(update),
                ExpectEventKind::ProfileUpdate {
                    name,
                    description,
                    alias,
                },
            ) => {
                assert_eq!(update.name.as_deref(), name.as_deref());
                assert_eq!(
                    update.description.as_deref(),
                    description.as_deref()
                );
                assert_eq!(update.alias.as_deref(), alias.as_deref());
            }
            (
                ContentBody::VerificationClaim(claim),
                ExpectEventKind::VerificationClaim { schema, fields },
            ) => {
                let got_schema = claim.schema.as_ref().expect("missing schema");
                let got_schema =
                    VerificationSchema::decode(&*got_schema.schema_bytes)
                        .expect("invalid schema");
                assert_eq!(got_schema, *schema);

                for (key, got) in &claim.fields {
                    let expected = fields
                        .get(key.as_str())
                        .unwrap_or_else(|| panic!("unexpected field '{key}'"));
                    assert_eq!(got, expected.as_bytes());
                }
                assert_eq!(claim.fields.len(), fields.len());
            }
            (content, expected) => {
                panic!("unexpected event: {content:?}, expected: {expected:?}")
            }
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ExpectHint {
    Identity(String),
    Profile(EventKey),
    Post(EventKey),
    Delete(EventKey),
    Labels {
        post: EventKey,
        values: Vec<String>,
    },
    Reaction {
        post: EventKey,
        emoji: String,
        positive: bool,
    },
}

impl ExpectHint {
    fn moderator_identity() -> ExpectHint {
        ExpectHint::Identity(
            "020225a394cac01413ff43527f1644b1772d78d2cea873de1e8ae2f9c3c9f47b"
                .to_owned(),
        )
    }
}

pub fn expect_hints(got: &[EventHint], mut expected: Vec<ExpectHint>) {
    eprintln!("Got hints: {:#?}", got);
    eprintln!("Expected hints: {:#?}", expected);
    for got in got {
        let event_bundle = got.event_bundle.as_ref().unwrap();
        let content = Content::decode(
            &*event_bundle
                .serialized_content
                .as_ref()
                .unwrap()
                .content_bytes,
        )
        .unwrap();
        let hint_content = content.content_body.as_ref().unwrap();
        let hint_event = Event::decode(
            &*event_bundle.signed_event.as_ref().unwrap().event_bytes,
        )
        .unwrap();

        // Ordering of the hints is not guaranteed, so we need find the hint we
        // expect.
        let expected = find_expected(&mut expected, hint_content, &hint_event)
            .unwrap_or_else(|| panic!("unexpected hint: {hint_content:?}"));

        match (hint_content, expected) {
            (
                ContentBody::Identity(identity),
                ExpectHint::Identity(expected),
            ) => {
                assert_eq!(identity.derive_hex_key(), *expected);
            }
            (ContentBody::Delete(delete), ExpectHint::Delete(expected)) => {
                assert_eq!(*delete.event_key.as_ref().unwrap(), expected);
            }
            (ContentBody::Post(_), ExpectHint::Post(expected))
            | (ContentBody::ProfileUpdate(_), ExpectHint::Profile(expected)) => {
                let key = hint_event.key.as_ref().unwrap();
                assert_eq!(*key, expected);
            }
            (
                ContentBody::Labels(labels),
                ExpectHint::Labels { post, values },
            ) => {
                assert_eq!(*labels.event_key.as_ref().unwrap(), post);
                assert_eq!(labels.label_values, values);
            }
            (
                ContentBody::Reaction(reaction),
                ExpectHint::Reaction {
                    post,
                    emoji,
                    positive,
                },
            ) => {
                assert_eq!(*reaction.event_key.as_ref().unwrap(), post);
                assert_eq!(reaction.emoji.as_deref(), Some(emoji).as_deref());
                assert_eq!(reaction.positive, positive);
            }
            // This will panic at not being able to find the expected event
            // above.
            _ => unreachable!(),
        }
    }
    if !expected.is_empty() {
        panic!("missing expected hints: {expected:#?}");
    }
}

fn find_expected(
    expected: &mut Vec<ExpectHint>,
    hint_content: &ContentBody,
    hint_event: &Event,
) -> Option<ExpectHint> {
    let idx = match hint_content {
        ContentBody::Identity(identity) => {
            let got = identity.derive_hex_key();
            expected.iter().position(|e| matches!(e, ExpectHint::Identity(expected) if *expected == got))?
        }
        ContentBody::Delete(delete) => {
            let got = delete.event_key.as_ref().unwrap();
            expected.iter().position(|e| matches!(e, ExpectHint::Delete(expected) if expected == got))?
        }
        ContentBody::Post(_) => {
            let got = hint_event.key.as_ref().unwrap();
            expected.iter().position(
                |e| matches!(e, ExpectHint::Post(expected) if expected == got),
            )?
        }
        ContentBody::ProfileUpdate(_) => {
            let got = hint_event.key.as_ref().unwrap();
            expected.iter().position(
                |e| matches!(e, ExpectHint::Profile(expected) if expected == got),
            )?
        }
        ContentBody::Labels(labels) => {
            let got = labels.event_key.as_ref().unwrap();
            expected.iter().position(
                |e| matches!(e, ExpectHint::Labels { post, ..} if post == got),
            )?
        }
        ContentBody::Reaction(reaction) => {
            let got = reaction.event_key.as_ref().unwrap();
            expected.iter().position(
                |e| matches!(e, ExpectHint::Reaction { post, ..} if post == got),
            )?
        }
        _ => return None,
    };
    Some(expected.swap_remove(idx))
}

#[allow(clippy::too_many_arguments)]
fn make_event(
    collection: i32,
    identity: &str,
    signing_key: &SigningKey,
    sequence: u64,
    identity_sequence: u64,
    vector_clock: VectorClock,
    previous_signature: Vec<u8>,
    previous_root: Vec<u8>,
    digest: ContentDigest,
    created_at: u64,
) -> Event {
    Event {
        key: Some(EventKey {
            collection,
            identity: identity.to_string(),
            signed_by: Some(public_key_of(signing_key)),
            sequence,
        }),
        identity_sequence,
        vector_clock: Some(vector_clock),
        previous_signature,
        previous_root,
        content_digest: Some(digest),
        created_at,
        application: Some(Application {
            name: "Server Integration Tests".to_owned(),
            id: "social.harbor.tests".to_owned(),
            version: "0.0.1".to_owned(),
            url: "https://code.futo.org/harbor/harbor".to_owned(),
        }),
    }
}

fn bundle(signed_event: SignedEvent, content_bytes: Vec<u8>) -> EventBundle {
    EventBundle {
        signed_event: Some(signed_event),
        serialized_content: Some(SerializedContent { content_bytes }),
        event_proofs: vec![],
        meta: None,
    }
}

fn bundle_key(bundle: &EventBundle) -> EventKey {
    let signed_event = bundle.signed_event.as_ref().unwrap();
    Event::decode(&*signed_event.event_bytes)
        .unwrap()
        .key
        .unwrap()
}

/// Fake previous signature that passed validation (but is not valid).
fn fake_previous_signature() -> Vec<u8> {
    vec![1; 64]
}

/// Fake previous root that passed validation (but is not valid).
fn fake_previous_root() -> Vec<u8> {
    vec![1; 32]
}

/// Build a signed identity-collection bundle.
#[allow(clippy::too_many_arguments)]
pub fn make_identity_bundle(
    identity: &str,
    signing_key: &SigningKey,
    sequence: u64,
    identity_sequence: u64,
    vector_clock: Vec<u64>,
    identity_content: Identity,
    created_at: u64,
) -> EventBundle {
    let content = Content {
        content_body: Some(ContentBody::Identity(identity_content)),
    };
    let (content_bytes, digest) = content_with_digest(content);
    let event = make_event(
        COLLECTION_IDENTITY,
        identity,
        signing_key,
        sequence,
        identity_sequence,
        VectorClock {
            sequence: vector_clock,
        },
        fake_previous_signature(),
        fake_previous_root(),
        digest,
        created_at,
    );
    bundle(sign(signing_key, event), content_bytes)
}

#[allow(clippy::too_many_arguments)]
pub fn make_profile_update_bundle(
    identity: &str,
    signing_key: &SigningKey,
    sequence: u64,
    identity_sequence: u64,
    vector_clock: Vec<u64>,
    update: ProfileUpdate,
    created_at: u64,
) -> EventBundle {
    let content = Content {
        content_body: Some(ContentBody::ProfileUpdate(update)),
    };
    let (content_bytes, digest) = content_with_digest(content);
    let event = make_event(
        COLLECTION_PROFILE_UPDATE,
        identity,
        signing_key,
        sequence,
        identity_sequence,
        VectorClock {
            sequence: vector_clock,
        },
        fake_previous_signature(),
        fake_previous_root(),
        digest,
        created_at,
    );
    bundle(sign(signing_key, event), content_bytes)
}

/// Build a signed feed-collection post bundle with `previous_root` set to
/// the MMR root over the signer's prior FEED events.
#[allow(clippy::too_many_arguments)]
pub fn make_post_bundle(
    identity: &str,
    signing_key: &SigningKey,
    sequence: u64,
    identity_sequence: u64,
    vector_clock: Vec<u64>,
    previous_root: Vec<u8>,
    text: &str,
    attributed_urls: &[&str],
    created_at: u64,
) -> EventBundle {
    let attributed_to = attributed_urls
        .iter()
        .map(|url| AttributedTo {
            to: Some(attributed_to::To::Link(Link {
                title: "Title".to_owned(),
                description: Some("Description".to_owned()),
                image: Some("Image".to_owned()),
                url: url.to_string(),
                ..Default::default()
            })),
        })
        .collect();
    let content = Content {
        content_body: Some(ContentBody::Post(Post {
            text: text.to_string(),
            attributed_to,
            ..Default::default()
        })),
    };
    let (content_bytes, digest) = content_with_digest(content);
    let event = make_event(
        COLLECTION_FEED,
        identity,
        signing_key,
        sequence,
        identity_sequence,
        VectorClock {
            sequence: vector_clock,
        },
        fake_previous_signature(),
        previous_root,
        digest,
        created_at,
    );
    bundle(sign(signing_key, event), content_bytes)
}

/// Build a signed verification-claim bundle carrying a one-field schema
/// (`handle`) and a value for it.
pub fn make_verification_claim_bundle(
    identity: &str,
    signing_key: &SigningKey,
    sequence: u64,
    identity_sequence: u64,
    vector_clock: Vec<u64>,
    handle: &str,
    created_at: u64,
) -> EventBundle {
    let schema = VerificationSchema {
        name: "X Verification".to_string(),
        description: String::new(),
        fields: vec![FieldDef {
            key: "handle".to_string(),
            kind: FieldKind::String as i32,
            format: None,
            required: true,
            description: "Handle".to_string(),
            regex: None,
            max_len: None,
        }],
    };
    let schema_bytes = prost::Message::encode_to_vec(&schema);
    let schema_digest = content_digest(&schema_bytes);

    let mut fields = HashMap::new();
    fields.insert("handle".to_string(), handle.as_bytes().to_vec());

    let content = Content {
        content_body: Some(ContentBody::VerificationClaim(VerificationClaim {
            schema: Some(SerializedVerificationSchema {
                schema_bytes,
                digest: Some(schema_digest),
            }),
            fields,
            ..Default::default()
        })),
    };
    let (content_bytes, digest) = content_with_digest(content);
    let event = make_event(
        COLLECTION_VERIFICATIONS,
        identity,
        signing_key,
        sequence,
        identity_sequence,
        VectorClock {
            sequence: vector_clock,
        },
        fake_previous_signature(),
        fake_previous_root(),
        digest,
        created_at,
    );
    bundle(sign(signing_key, event), content_bytes)
}

/// RFC 6962 leaf hash: `SHA256(0x00 || data)`. Mirrors `polycentric_common::merkle`.
pub fn leaf_hash(data: &[u8]) -> Vec<u8> {
    let mut h = Sha256::new();
    h.update([0x00u8]);
    h.update(data);
    h.finalize().to_vec()
}

/// RFC 6962 internal node hash: `SHA256(0x01 || left || right)`.
pub fn node_hash(left: &[u8], right: &[u8]) -> Vec<u8> {
    let mut h = Sha256::new();
    h.update([0x01u8]);
    h.update(left);
    h.update(right);
    h.finalize().to_vec()
}

/// Build a revocation bound for a single revoked signer with one collection.
pub fn make_revocation_bound(
    revoked_key: &SigningKey,
    collection: i32,
    head_signature: Vec<u8>,
    head_root: Vec<u8>,
    leaf_count: u64,
) -> RevocationBound {
    RevocationBound {
        revoked_key: Some(public_key_of(revoked_key)),
        targets: vec![EventProofTarget {
            collection,
            signature: head_signature,
            root: head_root,
            leaf_count,
        }],
    }
}

fn merkle_root(signatures: &[Vec<u8>]) -> Vec<u8> {
    merkle::merkle_tree_hash(signatures)
        .map(|h| h.to_vec())
        .unwrap_or_default()
}

/// Read the signature out of a freshly-built bundle (panics on a malformed bundle).
pub fn bundle_signature(b: &EventBundle) -> Vec<u8> {
    b.signed_event
        .as_ref()
        .expect("bundle missing signed_event")
        .signature
        .clone()
}

// Following are moderation / label integration tests: The server must be
// started with `HARBOR_MODERATION_IDENTITY` set to the value returned by
// `test_moderator_identity()`.

async fn publish_genesis(
    client: &mut EventSyncServiceClient<tonic::transport::Channel>,
    identity: &str,
    key: &SigningKey,
    created_at: u64,
) -> Vec<u8> {
    let initial = Identity {
        rotation_keys: vec![public_key_of(key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    };
    let bundle =
        make_identity_bundle(identity, key, 1, 1, vec![1], initial, created_at);
    let sig = bundle_signature(&bundle);
    let response = client
        .put_events(as_identity(
            identity,
            key,
            PutEventsRequest {
                event_bundles: vec![bundle],
            },
        ))
        .await
        .expect("genesis put failed")
        .into_inner();
    assert!(response.errors.is_empty(), "response: {response:?}");
    sig
}

async fn publish_post(
    client: &mut EventSyncServiceClient<tonic::transport::Channel>,
    identity: &str,
    key: &SigningKey,
    text: &str,
    attributed_urls: &[&str],
    created_at: u64,
) -> Vec<u8> {
    let bundle = make_post_bundle(
        identity,
        key,
        1,
        1,
        vec![1],
        vec![],
        text,
        attributed_urls,
        created_at,
    );
    let sig = bundle_signature(&bundle);
    let response = client
        .put_events(as_identity(
            identity,
            key,
            PutEventsRequest {
                event_bundles: vec![bundle],
            },
        ))
        .await
        .expect("post put failed")
        .into_inner();
    assert!(response.errors.is_empty(), "response: {response:?}");
    sig
}

fn get_post_event_key(identity: &str, key: &SigningKey) -> EventKey {
    EventKey {
        collection: COLLECTION_FEED,
        identity: identity.to_string(),
        signed_by: Some(public_key_of(key)),
        sequence: 1,
    }
}

/// Returns the labels bundle content if it decodes to Labels, panics otherwise.
fn assert_is_labels_bundle(
    bundle: &EventBundle,
    expected_target: &EventKey,
    expected_values: &[&str],
) {
    let sc = bundle
        .serialized_content
        .as_ref()
        .expect("bundle has serialized_content");
    let content = Content::decode(sc.content_bytes.as_slice())
        .expect("valid content protobuf");
    match &content.content_body {
        Some(ContentBody::Labels(labels)) => {
            let ek = labels.event_key.as_ref().expect("Labels has event_key");
            assert_eq!(ek.collection, expected_target.collection);
            assert_eq!(ek.identity, expected_target.identity);
            assert_eq!(ek.sequence, expected_target.sequence);
            let actual: Vec<&str> =
                labels.label_values.iter().map(|s| s.as_str()).collect();
            assert_eq!(actual, expected_values, "label_values mismatch");
        }
        _ => panic!(
            "expected Labels content body, got {:?}",
            content.content_body
        ),
    }
}

fn media_image_set(images: Vec<Image>) -> Media {
    Media {
        media: Some(media::Media::ImageSet(ImageSet { images })),
    }
}

async fn run_admin_cli(args: &[&str]) -> std::process::Output {
    // Build the admin CLI tool once and use the created binary below. This
    // avoids Cargo checking all the files and contention on the build lock.
    static BUILD: Once = Once::new();
    BUILD.call_once(|| {
        std::process::Command::new("cargo")
            .args(["build", "--quiet", "--bin", "server"])
            .current_dir("..")
            .status()
            .expect("failed to build server");
    });

    static RUN: Mutex<()> = Mutex::const_new(());

    let run_guard = RUN.lock().await;

    let output = tokio::process::Command::new("../../target/debug/server")
        .args(args)
        .current_dir("..")
        .stdin(std::process::Stdio::null())
        .output()
        .await
        .expect("failed to prune blobs via admin CLI");

    drop(run_guard);

    for line in String::from_utf8_lossy(&output.stdout).lines() {
        println!("admin CLI: {line}");
    }
    for line in String::from_utf8_lossy(&output.stderr).lines() {
        eprintln!("admin CLI: {line}");
    }

    output
}
