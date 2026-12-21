use std::collections::hash_map::Entry;
use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::{Arc, Mutex};

use polycentric_common::models::collections;
use polycentric_common::models::protos_v2::content::ContentBody;
use polycentric_common::models::protos_v2::{
    Content, ContentDigest, ContentDigestType, EventBundle, EventHint, GetVerificationClaimRequest,
    GetVerificationClaimResponse, ListTargetedVerificationClaimsRequest,
    ListTargetedVerificationClaimsResponse, ListVerificationClaimsRequest,
    ListVerificationClaimsResponse, ListVerificationTargetsRequest,
    ListVerificationTargetsResponse, ListVerificationVerifiesRequest,
    ListVerificationVerifiesResponse, ResolveVerifiedClaimsRequest, ResolveVerifiedClaimsResponse,
    VerificationClaimBundle, verifications_service_client::VerificationsServiceClient,
};
use prost::Message;

use crate::client::PolycentricClient;
use crate::lock::LockRecover;
use crate::query::client::fetch_local_first;
use crate::query::event::key::EventKey;
use crate::query::event::merge::{
    EventBundleResponse, EventDedupKey, bundle_created_at, event_dedup_key, merge_bundle,
    merge_event_bundles, merge_event_hints,
};
use crate::query::event::{GetEventArgs, get_candidates};
use crate::query::validation::{retain_validated_bundles, retain_validated_hints};
use crate::query::{QueryClient, QueryKey, QueryObservable, QueryOpts, channel};
use crate::store::keys::EventKey as StoreEventKey;

#[derive(Clone, Debug, uniffi::Record)]
pub struct ListVerificationClaimsArgs {
    pub claimed_by_identity: String,
    pub omit_labels: Vec<String>,
}

#[derive(Clone, Debug, uniffi::Record)]
pub struct GetVerificationClaimArgs {
    pub identity: String,
    pub sequence: u64,
    pub signer_key_prefix: Option<String>,
}

#[derive(Clone, Debug, uniffi::Record)]
pub struct ListVerificationTargetsArgs {
    pub claim_event_key: EventKey,
}

#[derive(Clone, Debug, uniffi::Record)]
pub struct ListVerificationVerifiesArgs {
    pub claim_event_key: EventKey,
}

#[derive(Clone, Debug, uniffi::Record)]
pub struct ListTargetedVerificationClaimsArgs {
    pub target_identity: String,
    pub omit_labels: Vec<String>,
}

#[derive(Clone, Debug, uniffi::Record)]
pub struct ResolveVerifiedClaimsArgs {
    /// Optional schema content-digest (sha256) bytes; scopes the search to
    /// that schema. None = any schema.
    pub schema_digest: Option<Vec<u8>>,
    /// Field key/value pairs (STRING) a claim must contain.
    pub fields: HashMap<String, String>,
    /// Trust-root identities; only claims verified by one of these are
    /// returned.
    pub verified_by_identities: Vec<String>,
}

impl EventBundleResponse for GetVerificationClaimResponse {
    fn bundles_mut(&mut self) -> &mut Vec<EventBundle> {
        &mut self.candidates
    }
    fn hints_mut(&mut self) -> &mut Vec<EventHint> {
        &mut self.event_hints
    }
}

/// Responses carrying `claim_bundles` (a claim with its targets/verifies).
trait ClaimBundleResponse: Message + Default {
    fn claim_bundles_mut(&mut self) -> &mut Vec<VerificationClaimBundle>;
    fn hints_mut(&mut self) -> &mut Vec<EventHint>;
}

impl ClaimBundleResponse for ListVerificationClaimsResponse {
    fn claim_bundles_mut(&mut self) -> &mut Vec<VerificationClaimBundle> {
        &mut self.claim_bundles
    }
    fn hints_mut(&mut self) -> &mut Vec<EventHint> {
        &mut self.event_hints
    }
}

impl ClaimBundleResponse for ListTargetedVerificationClaimsResponse {
    fn claim_bundles_mut(&mut self) -> &mut Vec<VerificationClaimBundle> {
        &mut self.claim_bundles
    }
    fn hints_mut(&mut self) -> &mut Vec<EventHint> {
        &mut self.event_hints
    }
}

impl ClaimBundleResponse for ResolveVerifiedClaimsResponse {
    fn claim_bundles_mut(&mut self) -> &mut Vec<VerificationClaimBundle> {
        &mut self.claim_bundles
    }
    fn hints_mut(&mut self) -> &mut Vec<EventHint> {
        &mut self.event_hints
    }
}

/// Information about a claim.
/// The claimer's identity and the claim's event key are stored out of band.
#[derive(Debug, Default, PartialEq, Eq)]
struct ClaimState {
    /// The event keys of the claimer's live `VerificationTarget` events
    /// for this claim.
    targets: BTreeSet<StoreEventKey>,

    /// The event keys of live `VerificationVerify` events for this claim.
    verifications: BTreeSet<StoreEventKey>,
}

/// Structured verification data extracted from validated events that we can use
/// to assemble query responses.
#[derive(Debug, Default)]
struct VerificationsInfo {
    /// Claim state keyed by the claimer's identity, then the claim's event key.
    /// A claim may be present even if we have not found its claim event.
    claimers: HashMap<String, HashMap<StoreEventKey, ClaimState>>,

    /// The bundle of every tracked claim, target, and verify event.
    bundles: HashMap<StoreEventKey, EventBundle>,

    /// Identities whose verifications collection has already been tracked.
    tracked_identities: HashSet<String>,
}

impl VerificationsInfo {
    /// The state for `claim`, created if it does not exist yet.
    fn claim_mut(&mut self, claim: &StoreEventKey) -> &mut ClaimState {
        self.claimers
            .entry(claim.identity.clone())
            .or_default()
            .entry(claim.clone())
            .or_default()
    }

    fn add_claim(&mut self, event_key: StoreEventKey) {
        self.claim_mut(&event_key);
    }

    fn add_target(&mut self, claim: &StoreEventKey, target_event: StoreEventKey) {
        self.claim_mut(claim).targets.insert(target_event);
    }

    fn add_verification(&mut self, claim: &StoreEventKey, verification: StoreEventKey) {
        self.claim_mut(claim).verifications.insert(verification);
    }

    /// Track a validated bundle.
    /// Bundles that are not claims, targets, or verifies are skipped.
    fn track_bundle(&mut self, bundle: EventBundle) {
        // Extract event key and content body from `bundle`.
        let Some(key) = bundle
            .signed_event
            .as_ref()
            .and_then(|signed_event| StoreEventKey::from_signed_event(signed_event).ok())
        else {
            return;
        };

        if key.collection != collections::VERIFICATIONS {
            return;
        }

        let Some(body) = bundle
            .serialized_content
            .as_ref()
            .and_then(|content| Content::decode(content.content_bytes.as_slice()).ok())
            .and_then(|content| content.content_body)
        else {
            return;
        };

        // Track bundle based on content.
        match body {
            ContentBody::VerificationClaim(_) => self.add_claim(key.clone()),

            ContentBody::VerificationTarget(target) => {
                let Some(claim) = target
                    .claim_event_key
                    .and_then(|k| StoreEventKey::from_proto_key(k).ok())
                else {
                    return;
                };

                // Only the claim owner's own targeting events count.
                if claim.identity != key.identity {
                    return;
                }

                self.add_target(&claim, key.clone());
            }

            ContentBody::VerificationVerify(verify) => {
                let Some(claim) = verify
                    .claim_event_key
                    .and_then(|k| StoreEventKey::from_proto_key(k).ok())
                else {
                    return;
                };

                self.add_verification(&claim, key.clone());
            }
            _ => return,
        }

        // Keep the bundle so we can return it in queries.
        self.bundles.insert(key, bundle);
    }

    /// Track all valid and relevant events from `identity`'s verifications collection.
    fn track_identity(&mut self, client: &PolycentricClient, identity: &str) {
        // Skip identities that we are already tracking.
        if !self.tracked_identities.insert(identity.to_owned()) {
            return;
        }

        // Track all bundles in the verification collection
        match client.list_valid_events(identity, collections::VERIFICATIONS) {
            Ok(bundles) => {
                for bundle in bundles {
                    self.track_bundle(bundle);
                }
            }
            Err(e) => crate::logging::log_warn(|| {
                format!("verifications for {identity} unavailable: {e:?}")
            }),
        }
    }

    fn claim(&self, claim: &StoreEventKey) -> Option<&ClaimState> {
        self.claimers.get(&claim.identity)?.get(claim)
    }

    /// The keys of `claimer_identity`'s claims whose claim events we have found.
    fn claim_keys(&self, claimer_identity: &str) -> Vec<StoreEventKey> {
        let Some(claims) = self.claimers.get(claimer_identity) else {
            return vec![];
        };

        claims
            .keys()
            .filter(|key| self.bundles.contains_key(key))
            .cloned()
            .collect()
    }

    /// Return the provided keys sorted in chronological order.
    fn sorted_keys<'a>(
        &self,
        keys: impl IntoIterator<Item = &'a StoreEventKey>,
    ) -> Vec<&'a StoreEventKey> {
        let mut found: Vec<(&StoreEventKey, &EventBundle)> = keys
            .into_iter()
            .filter_map(|key| Some((key, self.bundles.get(key)?)))
            .collect();

        // Sort by time with the event key as a fallback
        found.sort_by_cached_key(|(key, bundle)| {
            (bundle_created_at(bundle).unwrap_or_default(), *key)
        });

        found.into_iter().map(|(key, _)| key).collect()
    }

    /// Copy the tracked bundles for `keys` and sort them in chronological order.
    fn sorted_bundles<'a>(
        &self,
        keys: impl IntoIterator<Item = &'a StoreEventKey>,
    ) -> Vec<EventBundle> {
        self.sorted_keys(keys)
            .into_iter()
            .filter_map(|key| self.bundles.get(key).cloned())
            .collect()
    }

    /// The bundles of the claimer's verification request events for `claim`.
    fn target_bundles(&self, claim: &StoreEventKey) -> Vec<EventBundle> {
        self.claim(claim)
            .map(|state| self.sorted_bundles(&state.targets))
            .unwrap_or_default()
    }

    /// The bundles of every tracked verification of `claim`.
    fn verify_bundles(&self, claim: &StoreEventKey) -> Vec<EventBundle> {
        self.claim(claim)
            .map(|state| self.sorted_bundles(&state.verifications))
            .unwrap_or_default()
    }

    /// The claim with its targets and verifications, if we found its claim event.
    fn claim_bundle(&self, claim: &StoreEventKey) -> Option<VerificationClaimBundle> {
        Some(VerificationClaimBundle {
            claim: Some(self.bundles.get(claim)?.clone()),
            targets: self.target_bundles(claim),
            verifies: self.verify_bundles(claim),
        })
    }
}

/// `claimer_identity`'s claims in reverse chronological order along with
/// its verification requests and verification events.
fn local_claim_bundles(
    client: &PolycentricClient,
    claimer_identity: &str,
) -> Vec<VerificationClaimBundle> {
    let mut info = VerificationsInfo::default();

    // Include the claimer's events.
    info.track_identity(client, claimer_identity);

    // Include events from all candidate verifiers for all claims from the claimer.
    let claims = info.claim_keys(claimer_identity);
    for claim in &claims {
        for verifier in client.candidate_verifiers_of(claim) {
            info.track_identity(client, verifier);
        }
    }

    // Collect bundles in reverse-chronological order.
    info.sorted_keys(&claims)
        .into_iter()
        .rev()
        .filter_map(|claim| info.claim_bundle(claim))
        .collect()
}

/// The claimer's targets for `claim`, assembled from the local stores.
fn local_target_bundles(client: &PolycentricClient, claim: &StoreEventKey) -> Vec<EventBundle> {
    // Include the claimer's events.
    let mut info = VerificationsInfo::default();
    info.track_identity(client, &claim.identity);

    // Return the verification request event bundles.
    info.target_bundles(claim)
}

/// The verifications of `claim`, assembled from the local stores.
fn local_verify_bundles(client: &PolycentricClient, claim: &StoreEventKey) -> Vec<EventBundle> {
    let mut info = VerificationsInfo::default();

    // Track the events from each candidate verifier for `claim`.
    for verifier in client.candidate_verifiers_of(claim) {
        info.track_identity(client, verifier);
    }

    // Return all valid verification events that we discovered.
    info.verify_bundles(claim)
}

/// Retrieve the locally-known labels for the claims in `claim_bundles` as
/// event hints.
fn claim_label_hints(
    client: &PolycentricClient,
    claim_bundles: &[VerificationClaimBundle],
) -> Vec<EventHint> {
    let mut hints: Vec<EventHint> = claim_bundles
        .iter()
        .filter_map(|group| group.claim.as_ref()?.signed_event.as_ref())
        .filter_map(|signed_event| StoreEventKey::from_signed_event(signed_event).ok())
        .flat_map(|key| client.label_bundles_for(&key))
        .map(|bundle| EventHint {
            event_bundle: Some(bundle),
        })
        .collect();

    retain_validated_hints(client, &mut hints);
    hints
}

/// Decodes each server response in `values` and extracts their event hints.
/// Returns them merged, deduplicated, and validated.
/// `take_hints` should be a function that returns the event hints from the response.
fn merged_server_hints<T: Message + Default>(
    values: &[Vec<u8>],
    client: &PolycentricClient,
    take_hints: impl Fn(T) -> Vec<EventHint>,
) -> Vec<EventHint> {
    // Extract and concat the hints from each server response.
    let mut hints: Vec<EventHint> = values
        .iter()
        .filter_map(|v| T::decode(v.as_slice()).ok())
        .flat_map(take_hints)
        .collect();

    // Deduplicate and validate the hints.
    merge_event_hints(&mut hints);
    retain_validated_hints(client, &mut hints);
    hints
}

/// Derive a `ListVerificationClaimsResponse` from local stores along
/// with provided event hints from servers.
fn local_list_claims_response(
    client: &PolycentricClient,
    claimer: &str,
    server_hints: Vec<EventHint>,
) -> ListVerificationClaimsResponse {
    let claim_bundles = local_claim_bundles(client, claimer);

    let mut event_hints = server_hints;
    event_hints.extend(claim_label_hints(client, &claim_bundles));
    merge_event_hints(&mut event_hints);

    ListVerificationClaimsResponse {
        claim_bundles,
        event_hints,
    }
}

/// Merge per-server claim bundles by claim key, combining each claim's
/// targets and verifies; dedupe and drop invalid bundles throughout.
fn merge_claim_bundle_responses<T: ClaimBundleResponse>(
    values: &[Vec<u8>],
    _previous: Option<&Vec<u8>>,
    client: &std::sync::Arc<std::sync::Mutex<crate::client::PolycentricClient>>,
) -> Vec<u8> {
    let mut merged: Vec<VerificationClaimBundle> = Vec::new();
    let mut hints: Vec<EventHint> = Vec::new();
    let mut index_by_claim: HashMap<EventDedupKey, usize> = HashMap::new();
    for v in values {
        let Ok(mut incoming) = T::decode(v.as_slice()) else {
            continue;
        };
        hints.append(incoming.hints_mut());
        for group in incoming.claim_bundles_mut().drain(..) {
            let Some(key) = group.claim.as_ref().and_then(event_dedup_key) else {
                continue;
            };
            match index_by_claim.entry(key) {
                Entry::Occupied(entry) => {
                    let existing = &mut merged[*entry.get()];

                    existing.claim = match (existing.claim.take(), group.claim) {
                        (Some(a), Some(b)) => Some(merge_bundle(a, b)),
                        (a, b) => a.or(b),
                    };

                    existing.targets.extend(group.targets);
                    existing.verifies.extend(group.verifies);
                }
                Entry::Vacant(entry) => {
                    entry.insert(merged.len());
                    merged.push(group);
                }
            }
        }
    }

    merge_event_hints(&mut hints);

    {
        let c = client.lock_recover();
        retain_validated_hints(&c, &mut hints);
        merged.retain_mut(|group| {
            let mut claim = Vec::from_iter(group.claim.take());
            retain_validated_bundles(&c, &mut claim);
            let Some(valid_claim) = claim.pop() else {
                return false;
            };
            group.claim = Some(valid_claim);
            merge_event_bundles(&mut group.targets);
            retain_validated_bundles(&c, &mut group.targets);
            merge_event_bundles(&mut group.verifies);
            retain_validated_bundles(&c, &mut group.verifies);
            true
        });
    }

    let mut response = T::default();
    *response.claim_bundles_mut() = merged;
    *response.hints_mut() = hints;
    response.encode_to_vec()
}

/// Every bundle in a claim-bundle response, for the local event store.
fn all_bundles(claim_bundles: &[VerificationClaimBundle]) -> Vec<EventBundle> {
    let mut out = Vec::new();
    for group in claim_bundles {
        if let Some(claim) = &group.claim {
            out.push(claim.clone());
        }
        out.extend(group.targets.iter().cloned());
        out.extend(group.verifies.iter().cloned());
    }
    out
}

/// List an identity's verification claims in reverse-chronological order.
/// Responses are derived from both local store data and server responses.
/// Emits serialized `ListVerificationClaimsResponse` bytes.
pub fn list_verification_claims(
    query_client: &QueryClient<Vec<u8>>,
    query_key: Option<QueryKey>,
    args: ListVerificationClaimsArgs,
    opts: QueryOpts,
) -> Arc<dyn QueryObservable> {
    let claimer = args.claimed_by_identity;

    let request = ListVerificationClaimsRequest {
        claimed_by_identity: claimer.clone(),
        omit_labels: args.omit_labels,
    };

    let local_bytes = {
        let c = query_client.client().lock_recover();
        let response = local_list_claims_response(&c, &claimer, Vec::new());
        (!response.claim_bundles.is_empty()).then(|| response.encode_to_vec())
    };

    let merge_fn = move |values: &[Vec<u8>],
                         _previous: Option<&Vec<u8>>,
                         client: &Arc<Mutex<PolycentricClient>>| {
        let c = client.lock_recover();

        let hints = merged_server_hints(values, &c, |r: ListVerificationClaimsResponse| {
            r.event_hints
        });

        local_list_claims_response(&c, &claimer, hints).encode_to_vec()
    };

    let client = query_client.client().clone();
    let auth_as = opts.auth_as.clone();
    let query_fn = move |server_url: String| {
        let auth_as = auth_as.clone();
        let request = request.clone();
        let client = client.clone();
        async move {
            let response =
                VerificationsServiceClient::new(channel(&server_url, auth_as.as_ref()).await?)
                    .list_verification_claims(request)
                    .await
                    .map_err(|e| format!("list_verification_claims [{server_url}]: {e}"))?
                    .into_inner();
            let bytes = response.encode_to_vec();
            let hint_bundles: Vec<_> = response
                .event_hints
                .into_iter()
                .filter_map(|h| h.event_bundle)
                .collect();
            {
                let mut c = client.lock_recover();
                c.copy_bundles(hint_bundles);
                c.copy_bundles(all_bundles(&response.claim_bundles));
            }
            Ok(bytes)
        }
    };

    fetch_local_first(local_bytes, opts, |opts| {
        query_client.fetch(query_key, query_fn, merge_fn, opts)
    })
}

/// Return the candidate claims matching a partial event key along with the
/// hints that the servers shipped with them. Targets and verifies are not
/// included. Emits serialized `GetVerificationClaimResponse` bytes.
pub fn get_verification_claim(
    query_client: &QueryClient<Vec<u8>>,
    query_key: Option<QueryKey>,
    args: GetVerificationClaimArgs,
    opts: QueryOpts,
) -> Arc<dyn QueryObservable> {
    let GetVerificationClaimArgs {
        identity,
        sequence,
        signer_key_prefix,
    } = args;
    let request = GetVerificationClaimRequest {
        identity: identity.clone(),
        sequence,
    };
    let auth_as = opts.auth_as.clone();
    let fetch_response = move |server_url: String| {
        let request = request.clone();
        let auth_as = auth_as.clone();
        async move {
            Ok(
                VerificationsServiceClient::new(channel(&server_url, auth_as.as_ref()).await?)
                    .get_verification_claim(request)
                    .await
                    .map_err(|e| format!("get_verification_claim [{server_url}]: {e}"))?
                    .into_inner(),
            )
        }
    };
    get_candidates::<GetVerificationClaimResponse, _, _>(
        query_client,
        query_key,
        GetEventArgs {
            identity,
            collection: collections::VERIFICATIONS,
            sequence,
            signer_key_prefix,
        },
        fetch_response,
        opts,
    )
}

/// List a claim's verification requests in chronological order.
/// Responses are derived from both local store data and server responses.
/// Emits serialized `ListVerificationTargetsResponse` bytes.
pub fn list_verification_targets(
    query_client: &QueryClient<Vec<u8>>,
    query_key: Option<QueryKey>,
    args: ListVerificationTargetsArgs,
    opts: QueryOpts,
) -> Arc<dyn QueryObservable> {
    let claim: StoreEventKey = args.claim_event_key.clone().into();

    let request = ListVerificationTargetsRequest {
        claim_event_key: Some(args.claim_event_key.into()),
    };

    let local_bytes = {
        let c = query_client.client().lock_recover();
        let event_bundles = local_target_bundles(&c, &claim);

        (!event_bundles.is_empty()).then(|| {
            let response = ListVerificationTargetsResponse {
                event_bundles,
                event_hints: Vec::new(),
            };

            response.encode_to_vec()
        })
    };

    let merge_fn = move |values: &[Vec<u8>],
                         _previous: Option<&Vec<u8>>,
                         client: &Arc<Mutex<PolycentricClient>>| {
        let c = client.lock_recover();
        let response = ListVerificationTargetsResponse {
            event_hints: merged_server_hints(values, &c, |r: ListVerificationTargetsResponse| {
                r.event_hints
            }),
            event_bundles: local_target_bundles(&c, &claim),
        };

        response.encode_to_vec()
    };

    let client = query_client.client().clone();
    let auth_as = opts.auth_as.clone();
    let query_fn = move |server_url: String| {
        let auth_as = auth_as.clone();
        let request = request.clone();
        let client = client.clone();
        async move {
            let response =
                VerificationsServiceClient::new(channel(&server_url, auth_as.as_ref()).await?)
                    .list_verification_targets(request)
                    .await
                    .map_err(|e| format!("list_verification_targets [{server_url}]: {e}"))?
                    .into_inner();
            let bytes = response.encode_to_vec();
            let hint_bundles: Vec<_> = response
                .event_hints
                .into_iter()
                .filter_map(|h| h.event_bundle)
                .collect();
            {
                let mut c = client.lock_recover();
                c.copy_bundles(hint_bundles);
                c.copy_bundles(response.event_bundles);
            }
            Ok(bytes)
        }
    };

    fetch_local_first(local_bytes, opts, |opts| {
        query_client.fetch(query_key, query_fn, merge_fn, opts)
    })
}

/// List a claim's verifications in chronological order.
/// Responses are derived from both local store data and server responses.
/// Emits serialized `ListVerificationVerifiesResponse` bytes.
pub fn list_verification_verifies(
    query_client: &QueryClient<Vec<u8>>,
    query_key: Option<QueryKey>,
    args: ListVerificationVerifiesArgs,
    opts: QueryOpts,
) -> Arc<dyn QueryObservable> {
    let claim: StoreEventKey = args.claim_event_key.clone().into();

    let request = ListVerificationVerifiesRequest {
        claim_event_key: Some(args.claim_event_key.into()),
    };

    let local_bytes = {
        let c = query_client.client().lock_recover();
        let event_bundles = local_verify_bundles(&c, &claim);

        (!event_bundles.is_empty()).then(|| {
            let response = ListVerificationVerifiesResponse {
                event_bundles,
                event_hints: Vec::new(),
            };

            response.encode_to_vec()
        })
    };

    let merge_fn = move |values: &[Vec<u8>],
                         _previous: Option<&Vec<u8>>,
                         client: &Arc<Mutex<PolycentricClient>>| {
        let c = client.lock_recover();
        let response = ListVerificationVerifiesResponse {
            event_hints: merged_server_hints(values, &c, |r: ListVerificationVerifiesResponse| {
                r.event_hints
            }),
            event_bundles: local_verify_bundles(&c, &claim),
        };

        response.encode_to_vec()
    };

    let client = query_client.client().clone();
    let auth_as = opts.auth_as.clone();
    let query_fn = move |server_url: String| {
        let auth_as = auth_as.clone();
        let request = request.clone();
        let client = client.clone();
        async move {
            let response =
                VerificationsServiceClient::new(channel(&server_url, auth_as.as_ref()).await?)
                    .list_verification_verifies(request)
                    .await
                    .map_err(|e| format!("list_verification_verifies [{server_url}]: {e}"))?
                    .into_inner();
            let bytes = response.encode_to_vec();
            let hint_bundles: Vec<_> = response
                .event_hints
                .into_iter()
                .filter_map(|h| h.event_bundle)
                .collect();
            {
                let mut c = client.lock_recover();
                c.copy_bundles(hint_bundles);
                c.copy_bundles(response.event_bundles);
            }
            Ok(bytes)
        }
    };

    fetch_local_first(local_bytes, opts, |opts| {
        query_client.fetch(query_key, query_fn, merge_fn, opts)
    })
}

/// List the claims whose owners asked `target_identity` for verification —
/// the identity's inbox of verification requests. Emits serialized
/// `ListTargetedVerificationClaimsResponse` bytes.
pub fn list_targeted_verification_claims(
    query_client: &QueryClient<Vec<u8>>,
    query_key: Option<QueryKey>,
    args: ListTargetedVerificationClaimsArgs,
    opts: QueryOpts,
) -> Arc<dyn QueryObservable> {
    let request = ListTargetedVerificationClaimsRequest {
        target_identity: args.target_identity,
        omit_labels: args.omit_labels,
    };

    let client = query_client.client().clone();
    let auth_as = opts.auth_as.clone();
    let query_fn = move |server_url: String| {
        let auth_as = auth_as.clone();
        let request = request.clone();
        let client = client.clone();
        async move {
            let response =
                VerificationsServiceClient::new(channel(&server_url, auth_as.as_ref()).await?)
                    .list_targeted_verification_claims(request)
                    .await
                    .map_err(|e| format!("list_targeted_verification_claims [{server_url}]: {e}"))?
                    .into_inner();
            let bytes = response.encode_to_vec();
            let hint_bundles: Vec<_> = response
                .event_hints
                .into_iter()
                .filter_map(|h| h.event_bundle)
                .collect();
            {
                let mut c = client.lock_recover();
                c.copy_bundles(hint_bundles);
                c.copy_bundles(all_bundles(&response.claim_bundles));
            }
            Ok(bytes)
        }
    };

    Arc::new(query_client.fetch(
        query_key,
        query_fn,
        merge_claim_bundle_responses::<ListTargetedVerificationClaimsResponse>,
        opts,
    ))
}

/// Reverse lookup: claims matching a schema + field values that are verified
/// by a trusted identity, each with its targets and verifies. Emits
/// serialized `ResolveVerifiedClaimsResponse` bytes.
pub fn resolve_verified_claims(
    query_client: &QueryClient<Vec<u8>>,
    query_key: Option<QueryKey>,
    args: ResolveVerifiedClaimsArgs,
    opts: QueryOpts,
) -> Arc<dyn QueryObservable> {
    let request = ResolveVerifiedClaimsRequest {
        schema_digest: args.schema_digest.map(|value| ContentDigest {
            r#type: ContentDigestType::Sha256 as i32,
            value,
        }),
        fields: args.fields,
        verified_by_identities: args.verified_by_identities,
    };

    let client = query_client.client().clone();
    let auth_as = opts.auth_as.clone();
    let query_fn = move |server_url: String| {
        let auth_as = auth_as.clone();
        let request = request.clone();
        let client = client.clone();
        async move {
            let response =
                VerificationsServiceClient::new(channel(&server_url, auth_as.as_ref()).await?)
                    .resolve_verified_claims(request)
                    .await
                    .map_err(|e| format!("resolve_verified_claims [{server_url}]: {e}"))?
                    .into_inner();
            let bytes = response.encode_to_vec();
            let hint_bundles: Vec<_> = response
                .event_hints
                .into_iter()
                .filter_map(|h| h.event_bundle)
                .collect();
            {
                let mut c = client.lock_recover();
                c.copy_bundles(hint_bundles);
                c.copy_bundles(all_bundles(&response.claim_bundles));
            }
            Ok(bytes)
        }
    };

    Arc::new(query_client.fetch(
        query_key,
        query_fn,
        merge_claim_bundle_responses::<ResolveVerifiedClaimsResponse>,
        opts,
    ))
}
