//! Search-service RPCs surfaced as observables via `Query`.

use std::cmp::{Ordering, Reverse};
use std::collections::hash_map::Entry;
use std::collections::{HashMap, HashSet};
use std::iter::Peekable;
use std::sync::{Arc, Mutex};
use std::{mem, vec};

use polycentric_common::models::protos_v2::{
    Content, Event, EventBundle, EventHint, PageInfo, PageParams, SearchPostsRequest,
    SearchPostsResponse, SearchResult, SearchUsersRequest, SearchUsersResponse, SortPostsBy,
    SortUsersBy, content, search_service_client::SearchServiceClient,
};
use prost::Message;

use crate::client::PolycentricClient;
use crate::lock::LockRecover;
use crate::query::blocks::{is_blocked_bundle, retain_unblocked_hints};
use crate::query::event::merge::{
    EventDedupKey, copy_hints, decayed_upvote_key, event_dedup_key, merge_bundle, merge_event_hints,
};
use crate::query::pagination::{FakeCursorToken, merge_page_info, prepare_page_info};
use crate::query::validation::retain_validated_hints;
use crate::query::{QueryClient, QueryKey, QueryObservable, QueryOpts, channel};
use crate::time::now_millis;

#[derive(Clone, Copy, Debug, uniffi::Enum)]
pub enum SearchPostsSort {
    Default,
    Top,
    Latest,
}

impl From<SearchPostsSort> for SortPostsBy {
    fn from(sort: SearchPostsSort) -> Self {
        match sort {
            SearchPostsSort::Default => SortPostsBy::Default,
            SearchPostsSort::Top => SortPostsBy::Top,
            SearchPostsSort::Latest => SortPostsBy::Latest,
        }
    }
}

#[derive(Clone, Copy, Debug, uniffi::Enum)]
pub enum SearchUsersSort {
    Default,
    Alpha,
}

impl From<SearchUsersSort> for SortUsersBy {
    fn from(sort: SearchUsersSort) -> Self {
        match sort {
            SearchUsersSort::Default => SortUsersBy::Default,
            SearchUsersSort::Alpha => SortUsersBy::Alpha,
        }
    }
}

#[derive(Clone, Debug, uniffi::Record)]
pub struct SearchPostsArgs {
    pub query: String,
    pub sort_by: Option<SearchPostsSort>,
    pub limit: Option<i32>,
    pub backward_token: Option<String>,
    pub forward_token: Option<String>,
    pub omit_labels: Vec<String>,
}

#[derive(Clone, Debug, uniffi::Record)]
pub struct SearchUsersArgs {
    pub query: String,
    pub sort_by: Option<SearchUsersSort>,
    pub limit: Option<i32>,
    pub backward_token: Option<String>,
    pub forward_token: Option<String>,
}

fn copy_result_bundles(client: &Arc<Mutex<PolycentricClient>>, results: &[SearchResult]) {
    let bundles: Vec<EventBundle> = results
        .iter()
        .filter_map(|r| r.event_bundle.clone())
        .collect();

    if !bundles.is_empty() {
        client.lock_recover().copy_bundles(bundles);
    }
}

/// Assume the event keys are the same and merge, keeping the best rank.
fn merge_search_result(left: SearchResult, right: SearchResult) -> SearchResult {
    let event_bundle = match (left.event_bundle, right.event_bundle) {
        (Some(l), Some(r)) => Some(merge_bundle(l, r)),
        (l, r) => l.or(r),
    };

    SearchResult {
        event_bundle,
        rank: left.rank.max(right.rank),
    }
}

/// Deduplicate `results`, merging all results whose bundles share an
/// event key. This function does *not* validate the bundles.
fn merge_search_results(results: &mut Vec<SearchResult>) {
    let original: Vec<SearchResult> = mem::take(results);

    let mut index: HashMap<EventDedupKey, usize> = HashMap::new();

    for result in original {
        match result.event_bundle.as_ref().and_then(event_dedup_key) {
            Some(k) => match index.get(&k) {
                Some(&i) => {
                    let existing = mem::take(&mut results[i]);
                    results[i] = merge_search_result(existing, result);
                }
                None => {
                    index.insert(k, results.len());
                    results.push(result);
                }
            },
            None => results.push(result),
        }
    }
}

/// Retain only results whose signed event passes `validate_event`.
fn retain_validated_results(client: &PolycentricClient, results: &mut Vec<SearchResult>) {
    results.retain(|r| {
        match r
            .event_bundle
            .as_ref()
            .and_then(|b| b.signed_event.as_ref().map(|se| (b, se)))
        {
            Some((b, se)) => client.validate_event(se, &b.event_proofs).is_ok(),
            None => false,
        }
    });
}

/// Retain only results that are not hidden by a block.
fn retain_unblocked_results(blocked: &HashSet<String>, results: &mut Vec<SearchResult>) {
    if blocked.is_empty() {
        return;
    }

    results.retain(|r| match r.event_bundle.as_ref() {
        Some(bundle) => !is_blocked_bundle(blocked, bundle),
        None => true,
    });
}

fn result_created_at(result: &SearchResult) -> Option<u64> {
    result
        .event_bundle
        .as_ref()?
        .signed_event
        .as_ref()
        .and_then(|se| Event::decode(se.event_bytes.as_slice()).ok())
        .map(|event| event.created_at)
}

fn result_profile_name(result: &SearchResult) -> Option<String> {
    let content_bytes = &result
        .event_bundle
        .as_ref()?
        .serialized_content
        .as_ref()?
        .content_bytes;

    match Content::decode(content_bytes.as_slice())
        .ok()?
        .content_body?
    {
        content::ContentBody::ProfileUpdate(profile) => profile.name.map(|n| n.to_lowercase()),
        _ => None,
    }
}

/// An enum of the various keys that search results (whether posts or users)
/// are sorted by, used for merging results from various servers.
#[derive(Debug, PartialEq, Eq, PartialOrd, Ord)]
enum SearchOrder {
    DecayedUpvotes(Reverse<u64>),
    CreatedAt(Reverse<u64>),
    Rank(Reverse<TotalF32>),
    /// Alphabetical for named profiles, and unnamed profiles go last.
    ProfileName {
        unnamed: bool,
        name: String,
    },
}

impl SearchPostsSort {
    fn order(self, result: &SearchResult, now_ms: u64) -> SearchOrder {
        match self {
            // For now, `Default` matches the `Top` ordering (decayed reactions)
            Self::Default | Self::Top => {
                let decayed = result.event_bundle.as_ref().map_or(0, |bundle| {
                    decayed_upvote_key(bundle, result_created_at(result), now_ms)
                });
                SearchOrder::DecayedUpvotes(Reverse(decayed))
            }
            Self::Latest => SearchOrder::CreatedAt(Reverse(result_created_at(result).unwrap_or(0))),
        }
    }
}

impl SearchUsersSort {
    fn order(self, result: &SearchResult) -> SearchOrder {
        match self {
            Self::Default => SearchOrder::Rank(Reverse(TotalF32(result.rank))),
            Self::Alpha => match result_profile_name(result) {
                Some(name) => SearchOrder::ProfileName {
                    unnamed: false,
                    name,
                },
                None => SearchOrder::ProfileName {
                    unnamed: true,
                    name: String::new(),
                },
            },
        }
    }
}

/// `f32` ordered by `f32::total_cmp`.
#[derive(Clone, Copy, Debug)]
struct TotalF32(f32);

impl PartialEq for TotalF32 {
    fn eq(&self, other: &Self) -> bool {
        self.cmp(other).is_eq()
    }
}

impl Eq for TotalF32 {}

impl PartialOrd for TotalF32 {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for TotalF32 {
    fn cmp(&self, other: &Self) -> Ordering {
        self.0.total_cmp(&other.0)
    }
}

fn interleave(
    server_results: Vec<Vec<SearchResult>>,
    key: impl Fn(&SearchResult) -> SearchOrder,
) -> Vec<SearchResult> {
    let total = server_results.iter().map(Vec::len).sum();
    let mut lists: Vec<Peekable<vec::IntoIter<(SearchOrder, SearchResult)>>> = server_results
        .into_iter()
        .map(|run| {
            run.into_iter()
                .map(|result| (key(&result), result))
                .collect::<Vec<_>>()
                .into_iter()
                .peekable()
        })
        .collect();

    let mut merged = Vec::with_capacity(total);
    loop {
        // For all lists, if the next element of that list has the best key, select
        // the list's index
        let list_index = lists
            .iter_mut()
            .enumerate()
            .filter_map(|(i, list)| list.peek().map(|(key, _)| (key, i)))
            .min()
            .map(|(_, i)| i);

        // Push the next element of the list selected above
        match list_index.and_then(|i| lists[i].next()) {
            Some((_, result)) => merged.push(result),
            None => break,
        }
    }
    merged
}

/// Responses carrying `results` + `event_hints` + `page_info`.
trait SearchResponse: Message + Default {
    fn results_mut(&mut self) -> &mut Vec<SearchResult>;
    fn hints_mut(&mut self) -> &mut Vec<EventHint>;
    fn page_info_mut(&mut self) -> &mut Option<PageInfo>;
}

impl SearchResponse for SearchPostsResponse {
    fn results_mut(&mut self) -> &mut Vec<SearchResult> {
        &mut self.results
    }
    fn hints_mut(&mut self) -> &mut Vec<EventHint> {
        &mut self.event_hints
    }
    fn page_info_mut(&mut self) -> &mut Option<PageInfo> {
        &mut self.page_info
    }
}

impl SearchResponse for SearchUsersResponse {
    fn results_mut(&mut self) -> &mut Vec<SearchResult> {
        &mut self.results
    }
    fn hints_mut(&mut self) -> &mut Vec<EventHint> {
        &mut self.event_hints
    }
    fn page_info_mut(&mut self) -> &mut Option<PageInfo> {
        &mut self.page_info
    }
}

/// Each previously emitted result's position, by event key.
fn anchored_positions<T: SearchResponse>(
    previous: Option<&Vec<u8>>,
) -> HashMap<EventDedupKey, usize> {
    let Some(Ok(mut previous)) = previous.map(|p| T::decode(p.as_slice())) else {
        return HashMap::new();
    };
    previous
        .results_mut()
        .iter()
        .enumerate()
        .filter_map(|(position, r)| Some((event_dedup_key(r.event_bundle.as_ref()?)?, position)))
        .collect()
}

/// Merge search results from servers: each server's results stay in order
/// relative to each other, but results between servers are interleaved based
/// on the ordering of the search (see `SearchOrder` for the various ordering
/// types). Results emitted in previous pages keep the same position.
///
/// Note that `all_server_responses` is expected to have pages from the same
/// server ordered relative to each other by the order they were sent.
fn merge_pages<T: SearchResponse>(
    all_server_responses: &[Vec<u8>],
    previous: Option<&Vec<u8>>,
    order: impl Fn(&SearchResult, u64) -> SearchOrder,
    now_ms: u64,
) -> T {
    let mut merged = T::default();

    let mut lists: Vec<Vec<SearchResult>> = Vec::new();
    let mut server_indices: HashMap<String, usize> = HashMap::new();
    for server_bytes in all_server_responses {
        if let Ok(mut search_response) = T::decode(server_bytes.as_slice()) {
            let server_name = search_response
                .page_info_mut()
                .as_ref()
                .and_then(|info| FakeCursorToken::decode(&info.end_cursor).ok())
                .and_then(|token| token.sole_server().map(str::to_owned));

            // We use `mem::take` because we borrow `search_response` again below,
            // and because `search_response` is generic
            let results = mem::take(search_response.results_mut());

            match server_name {
                Some(server) => match server_indices.entry(server) {
                    Entry::Occupied(entry) => lists[*entry.get()].extend(results),
                    Entry::Vacant(entry) => {
                        entry.insert(lists.len());
                        lists.push(results);
                    }
                },
                None => lists.push(results),
            }

            merged.hints_mut().append(search_response.hints_mut());
            *merged.page_info_mut() = merge_page_info(
                merged.page_info_mut().take(),
                search_response.page_info_mut().take(),
            );
        }
    }

    let mut results = interleave(lists, |r| order(r, now_ms));
    merge_search_results(&mut results);
    merge_event_hints(merged.hints_mut());

    let anchor = anchored_positions::<T>(previous);
    if !anchor.is_empty() {
        results.sort_by_cached_key(|r| {
            r.event_bundle
                .as_ref()
                .and_then(event_dedup_key)
                .and_then(|key| anchor.get(&key).copied())
                .unwrap_or(usize::MAX)
        });
    }

    *merged.results_mut() = results;
    merged
}

/// Merge every page, drop invalid and blocked results, and encode.
fn do_search_merge<T: SearchResponse>(
    values: &[Vec<u8>],
    previous: Option<&Vec<u8>>,
    client: &Arc<Mutex<PolycentricClient>>,
    for_identity: Option<&str>,
    order: impl Fn(&SearchResult, u64) -> SearchOrder,
) -> Vec<u8> {
    let mut merged = merge_pages::<T>(values, previous, order, now_millis());

    {
        let c = client.lock_recover();
        retain_validated_results(&c, merged.results_mut());
        retain_validated_hints(&c, merged.hints_mut());

        if let Some(identity) = for_identity {
            let blocked = c.blocked_identities_for(identity);
            retain_unblocked_results(&blocked, merged.results_mut());
            retain_unblocked_hints(&blocked, merged.hints_mut());
        }
    }

    merged.encode_to_vec()
}

/// Full-text search over posts.
pub fn search_posts(
    query_client: &QueryClient<Vec<u8>>,
    query_key: Option<QueryKey>,
    args: SearchPostsArgs,
    opts: QueryOpts,
) -> Arc<dyn QueryObservable> {
    let SearchPostsArgs {
        query,
        sort_by,
        limit,
        backward_token,
        forward_token,
        omit_labels,
    } = args;
    let client = query_client.client().clone();

    let auth_as = opts.auth_as.clone();
    let query_fn = move |server_url: String| {
        let auth_as = auth_as.clone();
        let query = query.clone();
        let omit_labels = omit_labels.clone();
        let client = client.clone();

        let (backward_token, backward_offset) =
            FakeCursorToken::extract(&backward_token, &server_url);
        let (forward_token, forward_offset) = FakeCursorToken::extract(&forward_token, &server_url);

        async move {
            let mut response =
                SearchServiceClient::new(channel(&server_url, auth_as.as_ref()).await?)
                    .search_posts(SearchPostsRequest {
                        query,
                        sort_by: sort_by.map(|s| SortPostsBy::from(s) as i32),
                        page_params: Some(PageParams {
                            limit,
                            backward_token,
                            forward_token,
                        }),
                        omit_labels,
                    })
                    .await
                    .map_err(|e| format!("search_posts [{server_url}]: {e}"))?
                    .into_inner();

            prepare_page_info(
                &mut response.page_info,
                &server_url,
                backward_offset,
                forward_offset,
            )?;
            let bytes = response.encode_to_vec();

            copy_hints(&client, response.event_hints);
            copy_result_bundles(&client, &response.results);
            Ok(bytes)
        }
    };

    let sort = sort_by.unwrap_or(SearchPostsSort::Default);
    let auth_identity = opts.auth_identity();
    let merge_fn = move |values: &[Vec<u8>],
                         previous: Option<&Vec<u8>>,
                         client: &Arc<Mutex<PolycentricClient>>| {
        do_search_merge::<SearchPostsResponse>(
            values,
            previous,
            client,
            auth_identity.as_deref(),
            |r, now_ms| sort.order(r, now_ms),
        )
    };

    Arc::new(query_client.fetch(query_key, query_fn, merge_fn, opts))
}

/// Full-text search over user profiles. Results are `ProfileUpdate`
/// event bundles; the author identity is the matched user.
pub fn search_users(
    query_client: &QueryClient<Vec<u8>>,
    query_key: Option<QueryKey>,
    args: SearchUsersArgs,
    opts: QueryOpts,
) -> Arc<dyn QueryObservable> {
    let SearchUsersArgs {
        query,
        sort_by,
        limit,
        backward_token,
        forward_token,
    } = args;
    let client = query_client.client().clone();

    let auth_as = opts.auth_as.clone();
    let query_fn = move |server_url: String| {
        let auth_as = auth_as.clone();
        let query = query.clone();
        let client = client.clone();

        let (backward_token, backward_offset) =
            FakeCursorToken::extract(&backward_token, &server_url);
        let (forward_token, forward_offset) = FakeCursorToken::extract(&forward_token, &server_url);

        async move {
            let mut response =
                SearchServiceClient::new(channel(&server_url, auth_as.as_ref()).await?)
                    .search_users(SearchUsersRequest {
                        query,
                        sort_by: sort_by.map(|s| SortUsersBy::from(s) as i32),
                        page_params: Some(PageParams {
                            limit,
                            backward_token,
                            forward_token,
                        }),
                    })
                    .await
                    .map_err(|e| format!("search_users [{server_url}]: {e}"))?
                    .into_inner();

            prepare_page_info(
                &mut response.page_info,
                &server_url,
                backward_offset,
                forward_offset,
            )?;
            let bytes = response.encode_to_vec();

            copy_hints(&client, response.event_hints);
            copy_result_bundles(&client, &response.results);
            Ok(bytes)
        }
    };

    let sort = sort_by.unwrap_or(SearchUsersSort::Default);
    let auth_identity = opts.auth_identity();
    let merge_fn = move |values: &[Vec<u8>],
                         previous: Option<&Vec<u8>>,
                         client: &Arc<Mutex<PolycentricClient>>| {
        do_search_merge::<SearchUsersResponse>(
            values,
            previous,
            client,
            auth_identity.as_deref(),
            |r, _| sort.order(r),
        )
    };

    Arc::new(query_client.fetch(query_key, query_fn, merge_fn, opts))
}

#[cfg(test)]
mod tests {
    use super::*;
    use polycentric_common::models::protos_v2::{
        Event, EventKey, EventMetadata, ProfileUpdate, PublicKey, SerializedContent, SignedEvent,
        content::ContentBody,
    };

    fn make_result(identity: &str, sequence: u64, rank: f32, created_at: u64) -> SearchResult {
        let event = Event {
            key: Some(EventKey {
                collection: 2,
                identity: identity.to_string(),
                signed_by: Some(PublicKey {
                    key_type: 1,
                    key: vec![0xAA],
                }),
                sequence,
            }),
            created_at,
            ..Default::default()
        };
        SearchResult {
            event_bundle: Some(EventBundle {
                signed_event: Some(SignedEvent {
                    signature: Vec::new(),
                    event_bytes: event.encode_to_vec(),
                }),
                serialized_content: None,
                event_proofs: Vec::new(),
                meta: None,
            }),
            rank,
        }
    }

    fn with_profile_name(mut result: SearchResult, name: &str) -> SearchResult {
        let content = Content {
            content_body: Some(ContentBody::ProfileUpdate(ProfileUpdate {
                name: Some(name.to_string()),
                ..Default::default()
            })),
        };
        result.event_bundle.as_mut().unwrap().serialized_content = Some(SerializedContent {
            content_bytes: content.encode_to_vec(),
        });
        result
    }

    #[test]
    fn dedupes_results_keeping_best_rank() {
        let mut results = vec![
            make_result("a", 1, 0.25, 10),
            make_result("a", 1, 0.75, 10),
            make_result("b", 1, 0.5, 10),
        ];
        merge_search_results(&mut results);
        assert_eq!(results.len(), 2);
        assert_eq!(results[0].rank, 0.75);
    }

    fn with_upvotes(mut result: SearchResult, upvotes: i32) -> SearchResult {
        result.event_bundle.as_mut().unwrap().meta = Some(EventMetadata {
            upvote_count: Some(upvotes),
            ..Default::default()
        });
        result
    }

    fn page(server: &str, results: Vec<SearchResult>) -> Vec<u8> {
        let mut page_info = Some(PageInfo {
            start_cursor: "start".to_string(),
            end_cursor: "end".to_string(),
            ..Default::default()
        });
        prepare_page_info(&mut page_info, server, 0, 0).unwrap();
        SearchPostsResponse {
            results,
            event_hints: Vec::new(),
            page_info,
        }
        .encode_to_vec()
    }

    fn merge(
        values: &[Vec<u8>],
        previous: Option<&Vec<u8>>,
        order: impl Fn(&SearchResult, u64) -> SearchOrder,
    ) -> SearchPostsResponse {
        merge_pages::<SearchPostsResponse>(values, previous, order, 1_000_000_000)
    }

    fn post_sorting(sort: SearchPostsSort) -> impl Fn(&SearchResult, u64) -> SearchOrder {
        move |r, now_ms| sort.order(r, now_ms)
    }

    fn user_sorting(sort: SearchUsersSort) -> impl Fn(&SearchResult, u64) -> SearchOrder {
        move |r, _| sort.order(r)
    }

    fn identities(response: &SearchPostsResponse) -> Vec<String> {
        response
            .results
            .iter()
            .map(|r| {
                Event::decode(
                    r.event_bundle
                        .as_ref()
                        .unwrap()
                        .signed_event
                        .as_ref()
                        .unwrap()
                        .event_bytes
                        .as_slice(),
                )
                .unwrap()
                .key
                .unwrap()
                .identity
            })
            .collect()
    }

    #[test]
    fn keeps_a_single_servers_order() {
        // Every key below disagrees with the order the server sent.
        let results = vec![
            with_profile_name(with_upvotes(make_result("a", 1, 0.1, 10), 1), "Charlie"),
            with_profile_name(with_upvotes(make_result("b", 1, 0.5, 20), 5), "Bob"),
            with_profile_name(with_upvotes(make_result("c", 1, 0.9, 30), 9), "Alice"),
        ];
        let values = [page("s1", results)];
        for sort in [
            SearchPostsSort::Default,
            SearchPostsSort::Top,
            SearchPostsSort::Latest,
        ] {
            let merged = merge(&values, None, post_sorting(sort));
            assert_eq!(identities(&merged), ["a", "b", "c"], "{sort:?}");
        }
        for sort in [SearchUsersSort::Default, SearchUsersSort::Alpha] {
            let merged = merge(&values, None, user_sorting(sort));
            assert_eq!(identities(&merged), ["a", "b", "c"], "{sort:?}");
        }
    }

    #[test]
    fn interleaves_servers_keeping_each_order() {
        let merged = merge(
            &[
                page(
                    "s1",
                    vec![make_result("a1", 1, 0.0, 30), make_result("a2", 1, 0.0, 10)],
                ),
                // Out of order for `CreatedAt`; b2 still follows b1.
                page(
                    "s2",
                    vec![make_result("b1", 1, 0.0, 20), make_result("b2", 1, 0.0, 40)],
                ),
            ],
            None,
            post_sorting(SearchPostsSort::Latest),
        );
        assert_eq!(identities(&merged), ["a1", "b1", "b2", "a2"]);
    }

    #[test]
    fn a_servers_pages_form_one_list() {
        let merged = merge(
            &[
                page(
                    "s1",
                    vec![make_result("a1", 1, 0.9, 10), make_result("a2", 1, 0.1, 10)],
                ),
                // Ranks above a2, but the server ordered it later also sent it on a new
                // page
                page("s1", vec![make_result("a3", 1, 0.5, 10)]),
                page("s2", vec![make_result("b1", 1, 0.3, 10)]),
            ],
            None,
            user_sorting(SearchUsersSort::Default),
        );
        // If the server's second page was not concatenated onto the server's list, we
        // would expect to see "a3" ordered differently
        assert_eq!(identities(&merged), ["a1", "b1", "a2", "a3"]);
    }

    #[test]
    fn non_adjacent_server_pages_form_one_list() {
        let merged = merge(
            &[
                // Same test as `a_servers_pages_form_one_list`, but the server pages for
                // "s1" are not adjacent
                page(
                    "s1",
                    vec![make_result("a1", 1, 0.9, 10), make_result("a2", 1, 0.1, 10)],
                ),
                page("s2", vec![make_result("b1", 1, 0.3, 10)]),
                page("s1", vec![make_result("a3", 1, 0.5, 10)]),
            ],
            None,
            user_sorting(SearchUsersSort::Default),
        );
        assert_eq!(identities(&merged), ["a1", "b1", "a2", "a3"]);
    }

    #[test]
    fn interleaves_by_decayed_upvotes() {
        let now_ms: u64 = 1_000_000_000;
        let hour_ms: u64 = 3_600_000;
        let merged = merge(
            &[
                page(
                    "s1",
                    vec![with_upvotes(
                        make_result("old", 1, 0.0, now_ms - 100 * hour_ms),
                        10,
                    )],
                ),
                page(
                    "s2",
                    vec![with_upvotes(make_result("new", 1, 0.0, now_ms), 1)],
                ),
            ],
            None,
            post_sorting(SearchPostsSort::Top),
        );
        assert_eq!(identities(&merged), ["new", "old"]);
    }

    #[test]
    fn interleaves_by_name_with_unnamed_last() {
        let merged = merge(
            &[
                page(
                    "s1",
                    vec![
                        with_profile_name(make_result("bob", 1, 0.0, 10), "Bob"),
                        make_result("unnamed", 1, 0.0, 10),
                    ],
                ),
                page(
                    "s2",
                    vec![
                        with_profile_name(make_result("alice", 1, 0.0, 10), "alice"),
                        with_profile_name(make_result("charlie", 1, 0.0, 10), "Charlie"),
                    ],
                ),
            ],
            None,
            user_sorting(SearchUsersSort::Alpha),
        );
        assert_eq!(identities(&merged), ["alice", "bob", "charlie", "unnamed"]);
    }

    #[test]
    fn duplicate_keeps_earliest_position_and_best_rank() {
        let merged = merge(
            &[
                page(
                    "s1",
                    vec![make_result("a", 1, 0.9, 10), make_result("d", 1, 0.2, 10)],
                ),
                page(
                    "s2",
                    vec![make_result("d", 1, 0.5, 10), make_result("b", 1, 0.4, 10)],
                ),
            ],
            None,
            user_sorting(SearchUsersSort::Default),
        );
        assert_eq!(identities(&merged), ["a", "d", "b"]);
        assert_eq!(merged.results[1].rank, 0.5);
    }

    #[test]
    fn emitted_results_keep_their_place() {
        let previous = SearchPostsResponse {
            results: vec![make_result("a", 1, 0.5, 10), make_result("b", 1, 0.4, 10)],
            ..Default::default()
        }
        .encode_to_vec();
        let merged = merge(
            &[
                page(
                    "s1",
                    vec![make_result("a", 1, 0.5, 10), make_result("b", 1, 0.4, 10)],
                ),
                // Outranks earlier results, but arrived after they were shown.
                page("s2", vec![make_result("c", 1, 0.9, 10)]),
            ],
            Some(&previous),
            user_sorting(SearchUsersSort::Default),
        );
        assert_eq!(identities(&merged), ["a", "b", "c"]);
    }
}
