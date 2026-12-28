use std::sync::{Arc, Mutex};

use polycentric_common::models::collections;
use polycentric_common::models::protos_v2::{
    EventHint, GetProfileRequest, GetProfileResponse, profile_service_client::ProfileServiceClient,
};
use prost::Message;

use crate::client::PolycentricClient;
use crate::lock::LockRecover;
use crate::query::client::fetch_local_first;
use crate::query::event::merge::decode_event;
use crate::query::validation::retain_validated_hints;
use crate::query::{QueryClient, QueryKey, QueryObservable, QueryOpts, channel};
use crate::store::keys::EventKey as StoreEventKey;

#[derive(Clone, Debug, uniffi::Record)]
pub struct GetProfileArgs {
    pub identity: String,
}

/// Build a `GetProfileResponse` for `identity` from our local stores.
/// Labels are included as event hints.
/// Counters are left at 0.
fn profile_response_from_stores(client: &PolycentricClient, identity: &str) -> GetProfileResponse {
    let event_bundles = client
        .list_valid_events(identity, collections::PROFILE)
        .unwrap_or_default();

    let mut event_hints: Vec<EventHint> = event_bundles
        .iter()
        .filter_map(decode_event)
        .filter_map(|event| StoreEventKey::from_event(event).ok())
        .flat_map(|key| client.label_bundles_for(&key))
        .map(|bundle| EventHint {
            event_bundle: Some(bundle),
        })
        .collect();

    retain_validated_hints(client, &mut event_hints);

    GetProfileResponse {
        event_bundles,
        event_hints,
        following_count: 0,
        followers_count: 0,
    }
}

/// Derive a serialized `GetProfileResponse` using bundles from our local stores.
/// Bundles from server responses should be copied to our local stores first.
/// Counters are still derived using the highest value in the server responses.
fn merge_profile_responses(
    values: &[Vec<u8>],
    client: &Arc<Mutex<PolycentricClient>>,
    identity: &str,
) -> Vec<u8> {
    let (following_count, followers_count) = values
        .iter()
        .filter_map(|v| GetProfileResponse::decode(v.as_slice()).ok())
        .fold((0, 0), |(following, followers), incoming| {
            (
                following.max(incoming.following_count),
                followers.max(incoming.followers_count),
            )
        });

    let mut merged = profile_response_from_stores(&client.lock_recover(), identity);
    merged.following_count = following_count;
    merged.followers_count = followers_count;
    merged.encode_to_vec()
}

/// Encode `identity`'s profile out of the local stores, returning `None` when
/// the store has no profile events for this identity. The follow counters
/// report zero until a server responds.
fn local_profile_bytes(query_client: &QueryClient<Vec<u8>>, identity: &str) -> Option<Vec<u8>> {
    let response = profile_response_from_stores(&query_client.client().lock_recover(), identity);
    (!response.event_bundles.is_empty()).then(|| response.encode_to_vec())
}

/// Fetch `identity`'s profile (its `PROFILE` collection events plus the
/// follow counters). Emits serialized `GetProfileResponse` bytes. The local
/// store answers first, following `fetch_mode` (`fetch_local_first`).
pub fn get_profile(
    query_client: &QueryClient<Vec<u8>>,
    query_key: Option<QueryKey>,
    args: GetProfileArgs,
    opts: QueryOpts,
) -> Arc<dyn QueryObservable> {
    let GetProfileArgs { identity } = args;

    let local_bytes = local_profile_bytes(query_client, &identity);

    let merge_fn = {
        let identity = identity.clone();
        move |values: &[Vec<u8>],
              _previous: Option<&Vec<u8>>,
              client: &Arc<Mutex<PolycentricClient>>| {
            merge_profile_responses(values, client, &identity)
        }
    };

    let client = query_client.client().clone();
    let auth_as = opts.auth_as.clone();
    let query_fn = move |server_url: String| {
        let auth_as = auth_as.clone();
        let identity = identity.clone();
        let client = client.clone();
        async move {
            let response = ProfileServiceClient::new(channel(&server_url, auth_as.as_ref()).await?)
                .get_profile(GetProfileRequest { identity })
                .await
                .map_err(|e| format!("get_profile [{server_url}]: {e}"))?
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

#[cfg(test)]
mod tests {
    use super::*;

    const IDENTITY: &str = "identity";

    fn client() -> Arc<Mutex<PolycentricClient>> {
        Arc::new(Mutex::new(PolycentricClient::new()))
    }

    fn response(following: u64, followers: u64) -> Vec<u8> {
        GetProfileResponse {
            event_bundles: Vec::new(),
            event_hints: Vec::new(),
            following_count: following,
            followers_count: followers,
        }
        .encode_to_vec()
    }

    #[test]
    fn merge_takes_the_largest_counters() {
        let merged =
            merge_profile_responses(&[response(3, 7), response(5, 2)], &client(), IDENTITY);
        let decoded = GetProfileResponse::decode(merged.as_slice()).unwrap();
        assert_eq!(decoded.following_count, 5);
        assert_eq!(decoded.followers_count, 7);
    }

    #[test]
    fn merge_ignores_undecodable_responses() {
        let merged = merge_profile_responses(&[vec![0xff], response(1, 2)], &client(), IDENTITY);
        let decoded = GetProfileResponse::decode(merged.as_slice()).unwrap();
        assert_eq!(decoded.following_count, 1);
        assert_eq!(decoded.followers_count, 2);
    }

    #[test]
    fn merge_of_nothing_reports_zero_counters() {
        let merged = merge_profile_responses(&[], &client(), IDENTITY);
        let decoded = GetProfileResponse::decode(merged.as_slice()).unwrap();
        assert_eq!(decoded.following_count, 0);
        assert_eq!(decoded.followers_count, 0);
    }
}
