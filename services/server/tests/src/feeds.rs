//! Tests for the feeds service.

use std::slice;

use prost::Message;

use crate::banning::set_ban_status;
use crate::*;

#[tokio::test]
async fn trusted_labels_served_in_feed_response() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();
    let (mut moderator, _guard) = TestClient::trusted_moderator().await;

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;

    let post_sig = publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "hello label world",
        &[],
        current_timestamp() + 1,
    )
    .await;

    let target_key = get_post_event_key(&author_identity, &author_key);
    let labels_sig = moderator.label_key(
        target_key.clone(),
        vec!["sexually-suggestive".to_string()],
        current_timestamp() + 2,
    );
    moderator.submit_events().await;

    // Get identity feed — no omit_labels.
    let resp = feed
        .get_identity_feed(GetIdentityFeedRequest {
            identity: author_identity.clone(),
            page_params: Some(PageParams {
                limit: Some(10),
                ..Default::default()
            }),
            omit_labels: vec![],
        })
        .await
        .expect("get_identity_feed failed")
        .into_inner();

    // Post is present.
    assert!(
        resp.event_bundles.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == post_sig)
            .unwrap_or(false)),
        "post should be returned in identity feed",
    );

    // Label event is present in event_hints.
    let label_bundle = resp
        .event_hints
        .iter()
        .find_map(|h| {
            let b = h.event_bundle.as_ref()?;
            if b.signed_event
                .as_ref()
                .map(|se| se.signature == labels_sig)
                .unwrap_or(false)
            {
                Some(b)
            } else {
                None
            }
        })
        .expect("Labels event should appear in event_hints");

    // The label event content decodes to a Labels targeting our post.
    assert_is_labels_bundle(
        label_bundle,
        &target_key,
        &["sexually-suggestive"],
    );

    // The label event carries the moderator identity (labeler visible).
    let label_event = label_bundle
        .signed_event
        .as_ref()
        .and_then(|se| Event::decode(se.event_bytes.as_slice()).ok())
        .expect("valid event bytes in label bundle");
    let label_event_key = label_event.key.as_ref().expect("event has key");
    assert_eq!(
        label_event_key.identity,
        moderator.identity(),
        "label event should carry the moderator identity",
    );
    assert_eq!(label_event_key.collection, COLLECTION_LABELS);
}

#[tokio::test]
async fn labeler_identity_served_with_feed_response() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();
    let (mut moderator, _guard) = TestClient::trusted_moderator().await;

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;

    publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "post labeled by a stranger",
        &[],
        current_timestamp() + 1,
    )
    .await;

    moderator.label_key(
        get_post_event_key(&author_identity, &author_key),
        vec!["violence".to_string()],
        current_timestamp() + 2,
    );
    moderator.submit_events().await;

    let resp = feed
        .get_identity_feed(GetIdentityFeedRequest {
            identity: author_identity.clone(),
            page_params: Some(PageParams {
                limit: Some(10),
                ..Default::default()
            }),
            omit_labels: vec![],
        })
        .await
        .expect("get_identity_feed failed")
        .into_inner();

    let keys: Vec<EventKey> = resp
        .event_hints
        .iter()
        .filter_map(|hint| {
            let signed = hint.event_bundle.as_ref()?.signed_event.as_ref()?;
            Event::decode(signed.event_bytes.as_slice()).ok()?.key
        })
        .collect();

    let labeler_identity_served = keys.iter().any(|key| {
        key.collection == COLLECTION_IDENTITY
            && key.identity == moderator.identity()
    });

    assert!(
        labeler_identity_served,
        "labeler identity chain should be hinted so the client can \
         validate the Labels event",
    );
}

#[tokio::test]
async fn omit_labels_hides_labeled_post() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();
    let (mut moderator, _guard) = TestClient::trusted_moderator().await;

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;

    let post_sig = publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "hide-me post",
        &[],
        current_timestamp() + 1,
    )
    .await;

    let target_key = get_post_event_key(&author_identity, &author_key);
    moderator.label_key(
        target_key,
        vec!["sexually-suggestive".to_string()],
        current_timestamp() + 2,
    );
    moderator.submit_events().await;

    // Query with omit_labels = ["sexually-suggestive"] → post should be hidden.
    let resp = feed
        .get_identity_feed(GetIdentityFeedRequest {
            identity: author_identity,
            page_params: Some(PageParams {
                limit: Some(10),
                ..Default::default()
            }),
            omit_labels: vec!["sexually-suggestive".to_string()],
        })
        .await
        .expect("get_identity_feed failed")
        .into_inner();

    assert!(
        !resp.event_bundles.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == post_sig)
            .unwrap_or(false)),
        "post should be hidden when omit_labels contains 'sexually-suggestive'",
    );
}

#[tokio::test]
async fn label_on_profile_served_with_the_profile() {
    let mut author = TestClient::new().await;
    author.profile_update(
        ProfileUpdate {
            name: Some("labeled profile".to_string()),
            ..Default::default()
        },
        current_timestamp(),
    );
    let profile_key = author.get_last_event_key();
    author.submit_events().await;

    let (mut moderator, _guard) = TestClient::trusted_moderator().await;
    moderator.label_key(
        profile_key.clone(),
        vec!["hate".to_string()],
        current_timestamp() + 1,
    );
    moderator.submit_events().await;

    let resp = connect_profile()
        .await
        .get_profile(GetProfileRequest {
            identity: author.identity().to_string(),
        })
        .await
        .expect("get_profile failed")
        .into_inner();
    assert_eq!(resp.event_bundles.len(), 1);
    expect_hints(
        &resp.event_hints,
        vec![
            ExpectHint::Identity(author.identity().to_string()),
            ExpectHint::moderator_identity(),
            ExpectHint::Labels {
                post: profile_key.clone(),
                values: vec!["hate".to_string()],
            },
        ],
    );

    // Feeds carry the profile label too, for clients rendering offline.
    author.post(
        Post {
            text: "by a labeled profile".to_string(),
            ..Default::default()
        },
        current_timestamp() + 2,
    );
    author.submit_events().await;
    let feed = connect_feeds()
        .await
        .get_identity_feed(GetIdentityFeedRequest {
            identity: author.identity().to_string(),
            page_params: Some(PageParams {
                limit: Some(10),
                ..Default::default()
            }),
            omit_labels: vec![],
        })
        .await
        .expect("get_identity_feed failed")
        .into_inner();
    expect_hints(
        &feed.event_hints,
        vec![
            ExpectHint::Identity(author.identity().to_string()),
            ExpectHint::moderator_identity(),
            ExpectHint::Profile(profile_key.clone()),
            ExpectHint::Labels {
                post: profile_key,
                values: vec!["hate".to_string()],
            },
        ],
    );
}

#[tokio::test]
async fn attribution_feed_returns_only_matching_posts() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let url = format!("https://example.com/{}", random_string());
    let other_url = format!("https://example.com/{}", random_string());

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();
    let other_key = generate_signing_key();
    let other_identity = Identity {
        rotation_keys: vec![public_key_of(&other_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;
    publish_genesis(
        &mut event,
        &other_identity,
        &other_key,
        current_timestamp(),
    )
    .await;

    let matching_sig = publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "post about the url",
        &[&url],
        current_timestamp() + 1,
    )
    .await;
    let other_sig = publish_post(
        &mut event,
        &other_identity,
        &other_key,
        "post about a different url",
        &[&other_url],
        current_timestamp() + 1,
    )
    .await;

    let resp = feed
        .get_attribution_feed(attribution_feed_request(&url, vec![]))
        .await
        .expect("get_attribution_feed failed")
        .into_inner();

    assert!(
        resp.event_bundles.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == matching_sig)
            .unwrap_or(false)),
        "post attributed to the queried url should be returned",
    );
    assert!(
        !resp.event_bundles.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == other_sig)
            .unwrap_or(false)),
        "post attributed to a different url should not be returned",
    );
}

#[tokio::test]
async fn attribution_feed_omit_labels_hides_labeled_post() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let url = format!("https://example.com/{}", random_string());

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();
    let (mut moderator, _guard) = TestClient::trusted_moderator().await;

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;

    let post_sig = publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "labeled post about the url",
        &[&url],
        current_timestamp() + 1,
    )
    .await;

    let target_key = get_post_event_key(&author_identity, &author_key);
    moderator.label_key(
        target_key,
        vec!["sexually-suggestive".to_string()],
        current_timestamp() + 2,
    );
    moderator.submit_events().await;

    // Without omit_labels the post is served.
    let resp = feed
        .get_attribution_feed(attribution_feed_request(&url, vec![]))
        .await
        .expect("get_attribution_feed failed")
        .into_inner();
    assert!(
        resp.event_bundles.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == post_sig)
            .unwrap_or(false)),
        "post should be returned when no omit_labels",
    );

    // With a matching omit_labels the post is hidden.
    let resp = feed
        .get_attribution_feed(attribution_feed_request(
            &url,
            vec!["sexually-suggestive".to_string()],
        ))
        .await
        .expect("get_attribution_feed failed")
        .into_inner();
    assert!(
        !resp.event_bundles.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == post_sig)
            .unwrap_or(false)),
        "post should be hidden when omit_labels contains 'sexually-suggestive'",
    );
}

/// Build a `GetAttributionFeedRequest` for posts attributed to `url`.
fn attribution_feed_request(
    url: &str,
    omit_labels: Vec<String>,
) -> GetAttributionFeedRequest {
    GetAttributionFeedRequest {
        attributed_to: Some(AttributedTo {
            to: Some(attributed_to::To::Link(Link {
                url: url.to_string(),
                ..Default::default()
            })),
        }),
        page_params: Some(PageParams {
            limit: Some(10),
            ..Default::default()
        }),
        omit_labels,
    }
}

/// A post attributed to `url`, described by `title`.
pub(crate) fn post_about(url: &str, title: &str, text: &str) -> Post {
    Post {
        text: text.to_owned(),
        attributed_to: vec![AttributedTo {
            to: Some(attributed_to::To::Link(Link {
                title: title.to_owned(),
                url: url.to_owned(),
                ..Default::default()
            })),
        }],
        ..Default::default()
    }
}

/// A page of the attributed-to feed as `(link, post_count)`, and its page
/// info.
async fn attributed_to_feed(
    sort_by: SortAttributedToBy,
    page_params: PageParams,
) -> (Vec<(Link, i64)>, PageInfo) {
    let resp = connect_feeds()
        .await
        .get_attributed_to_feed(GetAttributedToFeedRequest {
            identity: None,
            page_params: Some(page_params),
            sort_by: Some(sort_by as i32),
            ..Default::default()
        })
        .await
        .expect("get_attributed_to_feed failed")
        .into_inner();
    let items = resp
        .items
        .into_iter()
        .map(|item| {
            let Some(attributed_to::To::Link(link)) =
                item.attributed_to.and_then(|a| a.to)
            else {
                panic!("attributed-to feed item without a link");
            };
            (link, item.post_count)
        })
        .collect();
    (items, resp.page_info.expect("page info"))
}

/// The first 100 targets of the attributed-to feed, most posts first.
async fn top_attributions() -> Vec<(Link, i64)> {
    let first_page = PageParams {
        limit: Some(100),
        ..Default::default()
    };
    attributed_to_feed(SortAttributedToBy::TopComments, first_page)
        .await
        .0
}

#[tokio::test]
async fn attributed_to_feed_latest_first_pages_through_urls() {
    let older = format!("https://example.com/{}", random_string());
    let newer = format!("https://example.com/{}", random_string());

    let mut author = TestClient::new().await;
    let now = current_timestamp();
    author.post(post_about(&older, "Older", "one"), now + 1);
    author.post(post_about(&older, "Older", "two"), now + 2);
    author.post(post_about(&newer, "Newer", "three"), now + 3);
    author.submit_events().await;

    // Other tests post too, so walk the pages until both have been seen.
    let mut seen = Vec::new();
    let mut page_params = PageParams {
        limit: Some(1),
        ..Default::default()
    };
    for _ in 0..200 {
        let (items, page_info) =
            attributed_to_feed(SortAttributedToBy::Latest, page_params.clone())
                .await;
        assert!(items.len() <= 1, "pages hold at most `limit` targets");
        seen.extend(items.into_iter().map(|(link, _)| link.url));
        if seen.contains(&older) || !page_info.has_next_page {
            break;
        }
        page_params.forward_token = Some(page_info.end_cursor);
    }

    let position = |url: &str| {
        seen.iter()
            .position(|seen| seen == url)
            .unwrap_or_else(|| panic!("{url} is not in {seen:?}"))
    };
    assert!(
        position(&newer) < position(&older),
        "the target posted about latest should come first",
    );
}

#[tokio::test]
async fn attributed_to_feed_pages_through_urls_of_the_same_post() {
    let urls = [
        format!("https://example.com/{}", random_string()),
        format!("https://example.com/{}", random_string()),
    ];

    // Both targets share their latest post, so they sort the same.
    let mut post = post_about(&urls[0], "First", "about both");
    post.attributed_to
        .extend(post_about(&urls[1], "Second", "").attributed_to);
    let mut author = TestClient::new().await;
    author.post(post, current_timestamp() + 1);
    author.submit_events().await;

    for sort_by in [
        SortAttributedToBy::Latest,
        SortAttributedToBy::TopComments,
        SortAttributedToBy::TopVotes,
    ] {
        let mut seen = Vec::new();
        let mut page_params = PageParams {
            limit: Some(1),
            ..Default::default()
        };
        for _ in 0..200 {
            let (items, page_info) =
                attributed_to_feed(sort_by, page_params.clone()).await;
            seen.extend(items.into_iter().map(|(link, _)| link.url));
            if !page_info.has_next_page {
                break;
            }
            page_params.forward_token = Some(page_info.end_cursor);

            if urls.iter().all(|url| seen.contains(url)) {
                break;
            }
        }
        for url in &urls {
            assert!(seen.contains(url), "{sort_by:?}: {url} was skipped");
        }
    }
}

#[tokio::test]
async fn attributed_to_feed_filters_by_application() {
    let url = format!("https://example.com/{}", random_string());
    let one = format!("app.one.{}", random_string());
    let two = format!("app.two.{}", random_string());

    // A post about the url made with each application, and one with none.
    let mut author = TestClient::new().await;
    let now = current_timestamp();
    for (n, app_id) in [&one, &two].into_iter().enumerate() {
        let content = Content {
            content_body: Some(ContentBody::Post(post_about(
                &url,
                "Title",
                &format!("made with {app_id}"),
            ))),
        };
        let (content_bytes, digest) = content_with_digest(content);
        let mut event = author.make_event(
            COLLECTION_FEED,
            author.previous_signature(),
            author.previous_root(),
            digest,
            now + 1 + n as u64,
        );
        event.application = Some(Application {
            name: "Test".to_owned(),
            id: app_id.clone(),
            version: "v1".to_owned(),
            url: "https://example.com".to_owned(),
        });
        author.push_event_bundle2(event, content_bytes);
    }
    author.post(post_about(&url, "Title", "made with none"), now + 3);
    author.submit_events().await;

    let count = |only: Vec<&String>, omit: Vec<&String>| {
        let url = url.clone();
        let request = GetAttributedToFeedRequest {
            page_params: Some(PageParams {
                limit: Some(100),
                ..Default::default()
            }),
            sort_by: Some(SortAttributedToBy::Latest as i32),
            only_applications: only.into_iter().cloned().collect(),
            omit_applications: omit.into_iter().cloned().collect(),
            ..Default::default()
        };
        async move {
            connect_feeds()
                .await
                .get_attributed_to_feed(request)
                .await
                .expect("get_attributed_to_feed failed")
                .into_inner()
                .items
                .into_iter()
                .find(|item| {
                    matches!(
                        item.attributed_to.as_ref().and_then(|a| a.to.as_ref()),
                        Some(attributed_to::To::Link(link)) if link.url == url
                    )
                })
                .map(|item| item.post_count)
        }
    };

    assert_eq!(count(vec![], vec![]).await, Some(3), "all applications");
    assert_eq!(count(vec![&one], vec![]).await, Some(1), "only one");
    assert_eq!(count(vec![&one, &two], vec![]).await, Some(2), "only both");
    assert_eq!(count(vec![], vec![&one]).await, Some(2), "all but one");
    assert_eq!(count(vec![&one], vec![&one]).await, None, "none left");
}

#[tokio::test]
async fn top_attributions_orders_urls_by_commenters() {
    let discussed = format!("https://example.com/{}", random_string());
    let spammed = format!("https://example.com/{}", random_string());

    // Two identities post once about one url; a third posts more, and
    // later, about the other.
    let now = current_timestamp();
    for n in 1..=2 {
        let mut author = TestClient::new().await;
        author.post(post_about(&discussed, "Discussed", "one"), now + n);
        author.submit_events().await;
    }
    let mut author = TestClient::new().await;
    author.post(post_about(&spammed, "First title", "one"), now + 3);
    author.post(post_about(&spammed, "Second title", "two"), now + 4);
    author.post(post_about(&spammed, "Latest title", "three"), now + 5);
    author.submit_events().await;

    let top = top_attributions().await;
    let position = |url: &str| {
        top.iter()
            .position(|(link, _)| link.url == url)
            .unwrap_or_else(|| panic!("{url} is not in {top:?}"))
    };
    let (discussed_at, spammed_at) = (position(&discussed), position(&spammed));

    assert!(
        discussed_at < spammed_at,
        "more commenters should come first"
    );
    assert_eq!(top[discussed_at].1, 2);
    assert_eq!(top[spammed_at].1, 3, "every post is still counted");
    assert_eq!(
        top[spammed_at].0.title, "Latest title",
        "described as its latest post describes it",
    );
}

#[tokio::test]
async fn top_attributions_by_votes_orders_urls_by_net_votes() {
    let liked = format!("https://example.com/{}", random_string());
    let unvoted = format!("https://example.com/{}", random_string());
    let disliked = format!("https://example.com/{}", random_string());

    // Most liked is posted first, so decay works against the expected order.
    let now = current_timestamp();
    let mut author = TestClient::new().await;
    author.post(post_about(&liked, "Liked", "one"), now + 1);
    author.post(post_about(&unvoted, "Unvoted", "two"), now + 2);
    author.post(post_about(&disliked, "Disliked", "three"), now + 3);
    author.thumbs_down_to(&disliked, now + 4);
    author.thumbs_up_to(&liked, now + 5);
    author.submit_events().await;
    // `liked` ends up with 3 upvotes and 1 downvote.
    for n in 0..2 {
        let mut voter = TestClient::new().await;
        if n == 0 {
            voter.thumbs_up_to(&liked, now + 6);
        } else {
            voter.thumbs_down_to(&liked, now + 6);
        }
        voter.submit_events().await;
    }
    let mut voter = TestClient::new().await;
    voter.thumbs_up_to(&liked, now + 7);
    voter.submit_events().await;

    // Wait for the stats worker to count the votes.
    for _ in 0..100 {
        let (liked, disliked) =
            (attributed_to_stats(&liked), attributed_to_stats(&disliked));
        let (liked, disliked) = (liked.await, disliked.await);
        if (liked.upvote_count, liked.downvote_count) == (3, 1)
            && disliked.downvote_count == 1
        {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }

    // Other tests post too, so walk every page.
    let mut seen = Vec::new();
    let mut page_params = PageParams {
        limit: Some(100),
        ..Default::default()
    };
    for _ in 0..200 {
        let (items, page_info) = attributed_to_feed(
            SortAttributedToBy::TopVotes,
            page_params.clone(),
        )
        .await;
        seen.extend(items.into_iter().map(|(link, _)| link.url));
        if !page_info.has_next_page {
            break;
        }
        page_params.forward_token = Some(page_info.end_cursor);
    }

    let position = |url: &str| {
        seen.iter()
            .position(|seen| seen == url)
            .unwrap_or_else(|| panic!("{url} is not in the feed"))
    };
    assert!(
        position(&liked) < position(&unvoted),
        "more upvotes than downvotes should come before no votes",
    );
    assert!(
        position(&unvoted) < position(&disliked),
        "no votes should come before more downvotes than upvotes",
    );
}

#[tokio::test]
async fn top_attributions_by_votes_pages_in_order() {
    let urls: Vec<String> = (0..3)
        .map(|_| format!("https://example.com/{}", random_string()))
        .collect();

    let now = current_timestamp();
    let mut author = TestClient::new().await;
    for (n, url) in urls.iter().enumerate() {
        author.post(post_about(url, "Title", "text"), now + 1 + n as u64);
    }
    author.submit_events().await;
    // `urls[0]` gets 3 upvotes, `urls[1]` 2 and `urls[2]` 1.
    for voters in 0..3 {
        let mut voter = TestClient::new().await;
        for url in &urls[..urls.len() - voters] {
            voter.thumbs_up_to(url, now + 4);
        }
        voter.submit_events().await;
    }

    // Wait for the stats worker to count the votes.
    for _ in 0..100 {
        let mut counts = Vec::new();
        for url in &urls {
            counts.push(attributed_to_stats(url).await.upvote_count);
        }
        if counts == [3, 2, 1] {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }

    // One target per page, until ours have all been seen.
    let mut seen = Vec::new();
    let mut page_params = PageParams {
        limit: Some(1),
        ..Default::default()
    };
    for _ in 0..500 {
        let (items, page_info) = attributed_to_feed(
            SortAttributedToBy::TopVotes,
            page_params.clone(),
        )
        .await;
        assert!(items.len() <= 1, "pages hold at most `limit` targets");
        seen.extend(items.into_iter().map(|(link, _)| link.url));
        if urls.iter().all(|url| seen.contains(url)) || !page_info.has_next_page
        {
            break;
        }
        page_params.forward_token = Some(page_info.end_cursor);
    }

    let ours: Vec<&String> =
        seen.iter().filter(|url| urls.contains(url)).collect();
    assert_eq!(ours, urls.iter().collect::<Vec<_>>());
}

#[tokio::test]
async fn top_attributions_skips_deleted_posts() {
    let url = format!("https://example.com/{}", random_string());

    let mut author = TestClient::new().await;
    let now = current_timestamp();
    author.post(post_about(&url, "Title", "kept"), now + 1);
    author.post(post_about(&url, "Title", "deleted"), now + 2);
    let deleted = author.get_last_event_key();
    author.delete_key(deleted, now + 3);
    author.submit_events().await;

    let count = top_attributions()
        .await
        .into_iter()
        .find(|(link, _)| link.url == url)
        .map(|(_, count)| count);
    assert_eq!(count, Some(1));

    // The target's own stats count the same posts.
    assert_eq!(attributed_to_stats(&url).await.post_count, 1);
}

#[tokio::test]
async fn post_attributed_to_same_url_twice_is_counted_once() {
    let url = format!("https://example.com/{}", random_string());

    let mut client = TestClient::new().await;
    let now = current_timestamp();
    let mut post = post_about(&url, "First", "First post");
    post.attributed_to
        .extend(post_about(&url, "Second", "").attributed_to);
    client.post(post, now);
    client.post(post_about(&url, "Third", "Second post"), now + 1);
    client.submit_events().await;

    assert_eq!(attributed_to_stats(&url).await.post_count, 2);
}

/// The stats of the posts and reactions attributed to `url`.
pub(crate) async fn attributed_to_stats(
    url: &str,
) -> GetAttributedToStatsResponse {
    connect_feeds()
        .await
        .get_attributed_to_stats(GetAttributedToStatsRequest {
            attributed_to: Some(AttributedTo {
                to: Some(attributed_to::To::Link(Link {
                    url: url.to_string(),
                    ..Default::default()
                })),
            }),
        })
        .await
        .expect("get_attributed_to_stats failed")
        .into_inner()
}

#[tokio::test]
async fn attributed_to_stats_of_unknown_url_are_zero() {
    let url = format!("https://example.com/{}", random_string());
    let stats = attributed_to_stats(&url).await;
    assert_eq!(
        (stats.post_count, stats.upvote_count, stats.downvote_count),
        (0, 0, 0),
    );
}

#[tokio::test]
async fn omit_labels_non_matching_keeps_post_and_labels() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();
    let (mut moderator, _guard) = TestClient::trusted_moderator().await;

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;

    let post_sig = publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "warn-label post",
        &[],
        current_timestamp() + 1,
    )
    .await;

    let target_key = get_post_event_key(&author_identity, &author_key);
    let labels_sig = moderator.label_key(
        target_key.clone(),
        vec!["sexually-suggestive".to_string()],
        current_timestamp() + 2,
    );
    moderator.submit_events().await;

    // Query with a different label — post should stay, label event should be
    // present in the collection (client renders Warn from the collection).
    let resp = feed
        .get_identity_feed(GetIdentityFeedRequest {
            identity: author_identity,
            page_params: Some(PageParams {
                limit: Some(10),
                ..Default::default()
            }),
            omit_labels: vec!["hate".to_string()],
        })
        .await
        .expect("get_identity_feed failed")
        .into_inner();

    // Post is present.
    assert!(
        resp.event_bundles.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == post_sig)
            .unwrap_or(false)),
        "post should be returned when omit_labels doesn't match its label",
    );

    // Label event is still in event_hints.
    let _label_bundle = resp
        .event_hints
        .iter()
        .find_map(|h| {
            let b = h.event_bundle.as_ref()?;
            if b.signed_event
                .as_ref()
                .map(|se| se.signature == labels_sig)
                .unwrap_or(false)
            {
                Some(b)
            } else {
                None
            }
        })
        .expect(
            "Labels event should still be present in event_hints for Warn/Show",
        );
}

#[tokio::test]
async fn untrusted_labels_not_indexed() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;

    let post_sig = publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "test unmoderated",
        &[],
        current_timestamp() + 1,
    )
    .await;

    let target_key = get_post_event_key(&author_identity, &author_key);

    // Publish a Labels event from the impostor (NOT the trusted moderator).
    let mut impostor = TestClient::new().await;
    let impostor_labels_sig = impostor.label_key(
        target_key.clone(),
        vec!["sexually-suggestive".to_string()],
        current_timestamp() + 2,
    );
    impostor.submit_events().await;

    // Feed query — no omit_labels.
    let resp = feed
        .get_identity_feed(GetIdentityFeedRequest {
            identity: author_identity,
            page_params: Some(PageParams {
                limit: Some(10),
                ..Default::default()
            }),
            omit_labels: vec![],
        })
        .await
        .expect("get_identity_feed failed")
        .into_inner();

    // Post is present (not hidden — impostor's label is not trusted).
    assert!(
        resp.event_bundles.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == post_sig)
            .unwrap_or(false)),
        "post should be returned even though impostor labeled it",
    );

    // The impostor's Labels event is NOT in event_hints.
    assert!(
        !resp.event_hints.iter().any(|h| h
            .event_bundle
            .as_ref()
            .and_then(|b| b
                .signed_event
                .as_ref()
                .map(|se| se.signature == impostor_labels_sig))
            .unwrap_or(false)),
        "untrusted Labels event must NOT appear in event_hints collection",
    );
}

#[tokio::test]
async fn omit_labels_untrusted_label_does_not_hide() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;

    let post_sig = publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "impostor-labeled post",
        &[],
        current_timestamp() + 1,
    )
    .await;

    // Not the trusted moderator.
    let mut impostor = TestClient::new().await;
    impostor.label_key(
        get_post_event_key(&author_identity, &author_key),
        vec!["sexually-suggestive".to_string()],
        current_timestamp() + 2,
    );
    impostor.submit_events().await;

    // Query with omit_labels = ["sexually-suggestive"] — the label came from an untrusted
    // source so it was never indexed; the post should NOT be hidden.
    let resp = feed
        .get_identity_feed(GetIdentityFeedRequest {
            identity: author_identity,
            page_params: Some(PageParams {
                limit: Some(10),
                ..Default::default()
            }),
            omit_labels: vec!["sexually-suggestive".to_string()],
        })
        .await
        .expect("get_identity_feed failed")
        .into_inner();

    assert!(
        resp.event_bundles.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == post_sig)
            .unwrap_or(false)),
        "untrusted label must not be filterable via omit_labels — post should still appear",
    );
}

#[tokio::test]
async fn profile_and_following_feeds_include_counts_on_reposted_posts() {
    let mut author = TestClient::new().await;
    let post_signature = author.post_text("Original post", current_timestamp());
    let post_key = author.get_last_event_key();
    author.thumbs_up(post_key.clone(), current_timestamp());
    author.submit_events().await;

    let mut reposter = TestClient::new().await;
    reposter.thumbs_up(post_key.clone(), current_timestamp());
    let repost_signature = reposter.repost_key(post_key, current_timestamp());
    reposter.submit_events().await;

    let mut follower = TestClient::new().await;
    follower
        .follow_identity(reposter.identity().to_owned(), current_timestamp());
    follower.submit_events().await;

    let mut feeds = connect_feeds().await;
    let profile = feeds
        .get_identity_feed(GetIdentityFeedRequest {
            identity: reposter.identity().to_owned(),
            ..Default::default()
        })
        .await
        .expect("get_identity_feed failed")
        .into_inner();
    let following = feeds
        .get_following_feed(GetFollowingFeedRequest {
            follower_identity: follower.identity().to_owned(),
            sort_by: Some(SortPostsBy::Latest.into()),
            ..Default::default()
        })
        .await
        .expect("get_following_feed failed")
        .into_inner();

    for (name, feed) in [("profile", profile), ("following", following)] {
        assert_eq!(feed.event_bundles.len(), 1, "{name}");
        assert_eq!(
            bundle_signature(&feed.event_bundles[0]),
            repost_signature,
            "{name}"
        );

        let original = feed
            .event_hints
            .iter()
            .filter_map(|hint| hint.event_bundle.as_ref())
            .find(|bundle| bundle_signature(bundle) == post_signature)
            .unwrap_or_else(|| panic!("{name}: missing original post"));
        let meta = original
            .meta
            .as_ref()
            .unwrap_or_else(|| panic!("{name}: missing original post counts"));
        assert_eq!(meta.reaction_count, Some(2), "{name}");
        assert_eq!(meta.upvote_count, Some(2), "{name}");
        assert_eq!(meta.repost_count, Some(1), "{name}");
        assert_eq!(
            meta.emoji_reactions,
            [ReactionTally {
                emoji: "👍".to_owned(),
                positive: true,
                count: 2,
            }],
            "{name}"
        );
    }
}

#[tokio::test] // Regression test for #1492.
async fn identity_feed_include_reply_to_identity() {
    // One identity makes a post.
    let mut client = TestClient::new().await;
    client.post_text("Post", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;
    let poster_identity = client.identity().to_owned();

    // Another identity replies to the post
    let mut client = TestClient::new().await;
    client.reply(post_key.clone(), "Reply", current_timestamp());
    let reply_key = client.get_last_event_key();
    client.submit_events().await;
    let replier_identity = client.identity().to_owned();

    // And a third identity reposts that reply.
    let mut client = TestClient::new().await;
    client.repost_key(reply_key.clone(), current_timestamp());
    let repost_key = client.get_last_event_key();
    client.submit_events().await;
    let reposter_identity = client.identity().to_owned();

    let response = connect_feeds()
        .await
        .get_identity_feed(GetIdentityFeedRequest {
            identity: reposter_identity.clone(),
            page_params: None,
            omit_labels: Vec::new(),
        })
        .await
        .expect("get_identity_feed failed")
        .into_inner();

    expect_events(
        &response.event_bundles,
        &[ExpectEvent {
            key: repost_key,
            kind: ExpectEventKind::Repost {
                post: reply_key.clone(),
            },
        }],
    );

    expect_hints(
        &response.event_hints,
        vec![
            ExpectHint::Post(reply_key),
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(poster_identity),
            ExpectHint::Identity(replier_identity),
            ExpectHint::Identity(reposter_identity),
        ],
    );
}

pub(crate) async fn identity_feed(
    identity: String,
    expected_events: &[ExpectEvent<'_>],
    expected_hints: Vec<ExpectHint>,
) {
    let response = connect_feeds()
        .await
        .get_identity_feed(GetIdentityFeedRequest {
            identity,
            page_params: None,
            omit_labels: Vec::new(),
        })
        .await
        .expect("failed to call get_identity_feed")
        .into_inner();
    expect_events(&response.event_bundles, expected_events);
    expect_hints(&response.event_hints, expected_hints);
}

#[tokio::test]
async fn thread_no_labels_returns_post() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;

    let post_sig = publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "thread test post",
        &[],
        current_timestamp() + 1,
    )
    .await;

    let target_key = get_post_event_key(&author_identity, &author_key);

    let resp = feed
        .get_post_thread(GetPostThreadRequest {
            event_key: Some(target_key),
            limit: 10,
            omit_labels: vec![],
        })
        .await
        .expect("get_post_thread failed")
        .into_inner();

    // Post is present in the thread.
    assert!(
        resp.thread.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == post_sig)
            .unwrap_or(false)),
        "post should be returned in thread when no omit_labels",
    );

    // No label bundles in event_hints (no labels were published).
    for hint in &resp.event_hints {
        if let Some(bundle) = &hint.event_bundle {
            if let Some(se) = &bundle.signed_event {
                if let Ok(event) = Event::decode(se.event_bytes.as_slice()) {
                    if let Some(ek) = &event.key {
                        if ek.collection == COLLECTION_LABELS {
                            panic!(
                                "no Labels events should appear in hints without labels being published"
                            );
                        }
                    }
                }
            }
        }
    }
}

#[tokio::test]
async fn thread_omit_labels_matching_hides_post() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();
    let (mut moderator, _guard) = TestClient::trusted_moderator().await;

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;

    let post_sig = publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "hide-me thread post",
        &[],
        current_timestamp() + 1,
    )
    .await;

    let target_key = get_post_event_key(&author_identity, &author_key);
    let labels_sig = moderator.label_key(
        target_key.clone(),
        vec!["sexually-suggestive".to_string()],
        current_timestamp() + 2,
    );
    moderator.submit_events().await;

    let resp = feed
        .get_post_thread(GetPostThreadRequest {
            event_key: Some(target_key.clone()),
            limit: 10,
            omit_labels: vec!["sexually-suggestive".to_string()],
        })
        .await
        .expect("get_post_thread failed")
        .into_inner();

    // Post is hidden from the thread.
    assert!(
        !resp.thread.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == post_sig)
            .unwrap_or(false)),
        "post should be hidden from thread when omit_labels matches",
    );

    // Label event is present in event_hints.
    let label_bundle = resp
        .event_hints
        .iter()
        .find_map(|h| {
            let b = h.event_bundle.as_ref()?;
            if b.signed_event
                .as_ref()
                .map(|se| se.signature == labels_sig)
                .unwrap_or(false)
            {
                Some(b)
            } else {
                None
            }
        })
        .expect("Labels event should appear in event_hints");

    assert_is_labels_bundle(
        label_bundle,
        &target_key,
        &["sexually-suggestive"],
    );
}

#[tokio::test]
async fn thread_omit_labels_not_matching_keeps_post() {
    let mut event = connect_event_sync().await;
    let mut feed = connect_feeds().await;

    let author_key = generate_signing_key();
    let author_identity = Identity {
        rotation_keys: vec![public_key_of(&author_key)],
        signing_keys: vec![],
        revocation_bounds: vec![],
        servers: None,
        recovery_key: None,
        recovery_signature: None,
    }
    .derive_hex_key();
    let (mut moderator, _guard) = TestClient::trusted_moderator().await;

    publish_genesis(
        &mut event,
        &author_identity,
        &author_key,
        current_timestamp(),
    )
    .await;

    let post_sig = publish_post(
        &mut event,
        &author_identity,
        &author_key,
        "warn thread post",
        &[],
        current_timestamp() + 1,
    )
    .await;

    let target_key = get_post_event_key(&author_identity, &author_key);
    let labels_sig = moderator.label_key(
        target_key.clone(),
        vec!["sexually-suggestive".to_string()],
        current_timestamp() + 2,
    );
    moderator.submit_events().await;

    let resp = feed
        .get_post_thread(GetPostThreadRequest {
            event_key: Some(target_key),
            limit: 10,
            omit_labels: vec!["hate".to_string()],
        })
        .await
        .expect("get_post_thread failed")
        .into_inner();

    // Post is present.
    assert!(
        resp.thread.iter().any(|b| b
            .signed_event
            .as_ref()
            .map(|se| se.signature == post_sig)
            .unwrap_or(false)),
        "post should be returned when omit_labels doesn't match its label",
    );

    // Label event is still in event_hints.
    let _label_bundle = resp
        .event_hints
        .iter()
        .find_map(|h| {
            let b = h.event_bundle.as_ref()?;
            if b.signed_event
                .as_ref()
                .map(|se| se.signature == labels_sig)
                .unwrap_or(false)
            {
                Some(b)
            } else {
                None
            }
        })
        .expect(
            "Labels event should still be present in event_hints for non-matching omit",
        );
}

#[tokio::test]
async fn regression_2705_self_ref() {
    // A post that references itself used to crash the `GetPostThread` method.

    let mut client = TestClient::new().await;
    let mut self_ref_post_key = client.get_last_event_key();
    self_ref_post_key.collection = COLLECTION_FEED;
    let text = "Self-referencing post";
    client.reply(self_ref_post_key.clone(), text, current_timestamp());
    let post_key = client.get_last_event_key();
    // NOTE: this is important as this caused the issue.
    assert_eq!(post_key, self_ref_post_key);
    client.submit_events().await;

    post_thread(
        post_key.clone(),
        &[ExpectEvent {
            key: post_key.clone(),
            kind: ExpectEventKind::Post {
                text: text.into(),
                quote: None,
                reply: Some(PostReply {
                    root: Some(post_key.clone()),
                    parent: Some(post_key.clone()),
                }),
            },
        }],
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;
}

#[tokio::test]
async fn regression_2705_cycle_of_2() {
    // The first post references the second post that references the first post
    // (creating a cycle), used to crash the `GetPostThread` method.

    let mut client = TestClient::new().await;
    let mut post2_key = client.get_last_event_key();
    post2_key.collection = COLLECTION_FEED;
    post2_key.sequence = 2;
    let text1 = "Referencing cycle post 1";
    client.reply(post2_key.clone(), text1, current_timestamp());
    let post1_key = client.get_last_event_key();
    let text2 = "Referencing cycle post 2";
    client.reply(post1_key.clone(), text2, current_timestamp());
    // NOTE: this is important as this cycle caused the issue.
    assert_eq!(post2_key, client.get_last_event_key());

    client.submit_events().await;

    post_thread(
        post1_key.clone(),
        // NOTE: because post 2 is ordered both before and after post 1 (it
        // being a cycle and all) we'll leave the order unspecified and in this
        // case post 2 comes first. We should be free to change this in the
        // future.
        &[
            ExpectEvent {
                key: post2_key.clone(),
                kind: ExpectEventKind::Post {
                    text: text2.into(),
                    quote: None,
                    reply: Some(PostReply {
                        root: Some(post1_key.clone()),
                        parent: Some(post1_key.clone()),
                    }),
                },
            },
            ExpectEvent {
                key: post1_key.clone(),
                kind: ExpectEventKind::Post {
                    text: text1.into(),
                    quote: None,
                    reply: Some(PostReply {
                        root: Some(post2_key.clone()),
                        parent: Some(post2_key.clone()),
                    }),
                },
            },
        ],
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;

    post_thread(
        post2_key.clone(),
        // NOTE: see previous call for unexpected ordering (post 1 before post
        // 2).
        &[
            ExpectEvent {
                key: post1_key.clone(),
                kind: ExpectEventKind::Post {
                    text: text1.into(),
                    quote: None,
                    reply: Some(PostReply {
                        root: Some(post2_key.clone()),
                        parent: Some(post2_key.clone()),
                    }),
                },
            },
            ExpectEvent {
                key: post2_key.clone(),
                kind: ExpectEventKind::Post {
                    text: text2.into(),
                    quote: None,
                    reply: Some(PostReply {
                        root: Some(post1_key.clone()),
                        parent: Some(post1_key.clone()),
                    }),
                },
            },
        ],
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;
}

pub(crate) async fn post_thread(
    post_key: EventKey,
    expected_events: &[ExpectEvent<'_>],
    expected_hints: Vec<ExpectHint>,
) {
    let response = connect_feeds()
        .await
        .get_post_thread(GetPostThreadRequest {
            event_key: Some(post_key),
            limit: 0,
            omit_labels: Vec::new(),
        })
        .await
        .expect("failed to call get_post_thread")
        .into_inner();

    expect_events(&response.thread, expected_events);
    expect_hints(&response.event_hints, expected_hints);
}

#[tokio::test]
async fn get_post() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let target_key = client.get_last_event_key();
    client.submit_events().await;

    test_get_post(
        target_key,
        Some(EventMetadata {
            reply_count: Some(0),
            reaction_count: Some(0),
            upvote_count: Some(0),
            downvote_count: Some(0),
            emoji_reactions: Vec::new(),
            repost_count: Some(0),
            quote_count: Some(0),
        }),
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_not_created() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let target_key = client.get_last_event_key();
    client.pending.clear();
    // NOTE: not submitting the post event.

    test_get_post(target_key, None, Vec::new()).await;
}

#[tokio::test]
async fn get_post_deleted() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let target_key = client.get_last_event_key();
    client.delete_key(target_key.clone(), current_timestamp() + 1);
    client.submit_events().await;

    test_get_post(
        target_key.clone(),
        // We don't expect a post to be returned, but we do expect the deletion
        // event.
        None,
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            ExpectHint::Delete(target_key),
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_with_replies() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let replied_to_post = client.get_last_event_key();
    client.reply(
        replied_to_post.clone(),
        "Text that replies",
        current_timestamp(),
    );
    let post_with_reply = client.get_last_event_key();
    client.submit_events().await;

    // The original post that was replied to.
    test_get_post(
        replied_to_post.clone(),
        Some(EventMetadata {
            reply_count: Some(1),
            reaction_count: Some(0),
            upvote_count: Some(0),
            downvote_count: Some(0),
            emoji_reactions: Vec::new(),
            repost_count: Some(0),
            quote_count: Some(0),
        }),
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;

    // The post that replies to the other one.
    test_get_post(
        post_with_reply,
        Some(EventMetadata {
            reply_count: Some(0),
            reaction_count: Some(0),
            upvote_count: Some(0),
            downvote_count: Some(0),
            emoji_reactions: Vec::new(),
            repost_count: Some(0),
            quote_count: Some(0),
        }),
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_with_quotes() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let quoted_post = client.get_last_event_key();
    client.quote(quoted_post.clone(), "Text that quotes", current_timestamp());
    let post_with_quote = client.get_last_event_key();
    client.submit_events().await;

    // The original post that was quoted.
    test_get_post(
        quoted_post.clone(),
        Some(EventMetadata {
            reply_count: Some(0),
            reaction_count: Some(0),
            upvote_count: Some(0),
            downvote_count: Some(0),
            emoji_reactions: Vec::new(),
            repost_count: Some(0),
            quote_count: Some(1),
        }),
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;

    // The post that quotes the other one.
    test_get_post(
        post_with_quote,
        Some(EventMetadata {
            reply_count: Some(0),
            reaction_count: Some(0),
            upvote_count: Some(0),
            downvote_count: Some(0),
            emoji_reactions: Vec::new(),
            repost_count: Some(0),
            quote_count: Some(0),
        }),
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            ExpectHint::Post(quoted_post.clone()),
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_with_reposts() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post = client.get_last_event_key();
    client.repost_key(post.clone(), current_timestamp());
    client.submit_events().await;

    test_get_post(
        post.clone(),
        Some(EventMetadata {
            reply_count: Some(0),
            reaction_count: Some(0),
            upvote_count: Some(0),
            downvote_count: Some(0),
            emoji_reactions: Vec::new(),
            repost_count: Some(1),
            quote_count: Some(0),
        }),
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_with_labels() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post = client.get_last_event_key();
    client.submit_events().await;

    let (mut moderator, guard) = TestClient::trusted_moderator().await;
    let labels = vec!["Label".into()];
    moderator.label_key(post.clone(), labels.clone(), current_timestamp());
    moderator.submit_events().await;
    drop(guard);

    test_get_post(
        post.clone(),
        Some(EventMetadata {
            reply_count: Some(0),
            reaction_count: Some(0),
            upvote_count: Some(0),
            downvote_count: Some(0),
            emoji_reactions: Vec::new(),
            repost_count: Some(0),
            quote_count: Some(0),
        }),
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            ExpectHint::Labels {
                post,
                values: labels,
            },
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_with_reactions() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post = client.get_last_event_key();
    client.thumbs_up(post.clone(), current_timestamp());
    client.submit_events().await;
    let post_identity = client.identity().to_owned();

    let mut client = TestClient::new().await;
    client.thumbs_up(post.clone(), current_timestamp());
    client.submit_events().await;

    test_get_post(
        post,
        Some(EventMetadata {
            reply_count: Some(0),
            reaction_count: Some(2),
            upvote_count: Some(2),
            downvote_count: Some(0),
            emoji_reactions: vec![ReactionTally {
                emoji: "👍".to_owned(),
                positive: true,
                count: 2,
            }],
            repost_count: Some(0),
            quote_count: Some(0),
        }),
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(post_identity),
            /* Reactions are not included in the hints (yet).
            ExpectHint::Reaction("👍".to_owned(), true),
            ExpectHint::Reaction("👍".to_owned(), true),
            */
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_with_reply_and_quote_in_same_post() {
    let mut client = TestClient::new().await;
    client.post_text("Post", current_timestamp());
    let post_key = client.get_last_event_key();
    client.post(
        Post {
            text: "Reply and quote".to_owned(),
            quote: Some(post_key.clone()),
            reply: Some(PostReply {
                root: Some(post_key.clone()),
                parent: Some(post_key.clone()),
            }),
            ..Default::default()
        },
        current_timestamp(),
    );
    let reply_quote_key = client.get_last_event_key();
    client.submit_events().await;

    let metadata = |reply_count, quote_count| EventMetadata {
        reply_count: Some(reply_count),
        reaction_count: Some(0),
        upvote_count: Some(0),
        downvote_count: Some(0),
        emoji_reactions: Vec::new(),
        repost_count: Some(0),
        quote_count: Some(quote_count),
    };
    let hints = vec![
        ExpectHint::moderator_identity(),
        ExpectHint::Identity(client.identity().to_owned()),
    ];

    test_get_post(post_key.clone(), Some(metadata(1, 1)), hints.clone()).await;

    client.delete_key(reply_quote_key, current_timestamp());
    client.submit_events().await;
    test_get_post(post_key, Some(metadata(0, 0)), hints).await;
}

/// Run a `get_post` query using `target` to derive the filter.
/// Expect an event bundle with metadata matching `metadata` if present
/// or no candidates to be returned if `None`.
pub async fn test_get_post(
    target: EventKey,
    metadata: Option<EventMetadata>,
    hints: Vec<ExpectHint>,
) {
    let mut feed = connect_feeds().await;
    let response = feed
        .get_post(GetPostRequest {
            identity: target.identity.clone(),
            sequence: target.sequence,
            omit_labels: Vec::new(),
        })
        .await
        .expect("failed to get post")
        .into_inner();

    eprintln!("Got candidates: {:#?}", response.candidates);

    if let Some(metadata) = metadata {
        assert_eq!(response.candidates.len(), 1, "expected a single candidate");
        let event_bundle = &response.candidates[0];

        let content = Content::decode(
            &*event_bundle
                .serialized_content
                .as_ref()
                .unwrap()
                .content_bytes,
        )
        .unwrap();
        if !matches!(&content.content_body, Some(ContentBody::Post(_))) {
            panic!("unexpected event content: {content:?}");
        };

        let event = Event::decode(
            &*event_bundle.signed_event.as_ref().unwrap().event_bytes,
        )
        .unwrap();
        let key = event.key.as_ref().unwrap();
        assert_eq!(*key, target, "expected: {target:?}, event: {key:?}");

        assert_eq!(event_bundle.meta, Some(metadata));
    } else {
        assert!(response.candidates.is_empty(), "unexpected post");
    }

    expect_hints(&response.event_hints, hints);
}

#[tokio::test]
async fn get_post_quotes_self_quote() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    let quote_text = "Quoted myself";
    client.quote(post_key.clone(), quote_text, current_timestamp());
    let quote_key = client.get_last_event_key();
    client.submit_events().await;

    post_quotes(
        post_key.clone(),
        Vec::new(), // No omit labels.
        &[ExpectEvent {
            key: quote_key,
            kind: ExpectEventKind::Post {
                text: quote_text.into(),
                quote: Some(post_key),
                reply: None,
            },
        }],
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_returns_profile_events() {
    let mut client = TestClient::new().await;
    client.profile_update(
        ProfileUpdate {
            name: Some(random_string()),
            avatar: None,
            banner: None,
            description: None,
            alias: None,
        },
        current_timestamp(),
    );
    let profile_key = client.get_last_event_key();
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    let quote_text = "Quoted myself";
    client.quote(post_key.clone(), quote_text, current_timestamp());
    let quote_key = client.get_last_event_key();
    client.submit_events().await;

    post_quotes(
        post_key.clone(),
        Vec::new(), // No omit labels.
        &[ExpectEvent {
            key: quote_key,
            kind: ExpectEventKind::Post {
                text: quote_text.into(),
                quote: Some(post_key),
                reply: None,
            },
        }],
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            ExpectHint::Profile(profile_key),
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_multiple_quotes() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();

    let mut expected_events = Vec::with_capacity(3);
    let mut expected_hints = Vec::with_capacity(expected_events.len() + 1);
    expected_hints.push(ExpectHint::moderator_identity());
    for mut client in [client, TestClient::new().await, TestClient::new().await]
    {
        let identity = client.identity().to_owned();
        let quote_text = format!("Quote by {identity}");
        client.quote(post_key.clone(), &quote_text, current_timestamp());
        let quote_key = client.get_last_event_key();
        client.submit_events().await;

        expected_events.push(ExpectEvent {
            key: quote_key,
            kind: ExpectEventKind::Post {
                text: quote_text.into(),
                quote: Some(post_key.clone()),
                reply: None,
            },
        });
        expected_hints.push(ExpectHint::Identity(identity));
    }
    expected_events.reverse();

    post_quotes(
        post_key,
        Vec::new(), // No omit labels.
        &expected_events,
        expected_hints,
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_filter_by_omit_labels() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    let quote_text = "Quoted myself";
    client.quote(post_key.clone(), quote_text, current_timestamp());
    let quote_key = client.get_last_event_key();
    client.submit_events().await;

    let label = random_string();
    let labels = vec![label.clone()];
    let (mut moderator, guard) = TestClient::trusted_moderator().await;
    moderator.label_key(quote_key.clone(), labels.clone(), current_timestamp());
    moderator.submit_events().await;
    drop(guard);

    // No label filtering should show the quote.
    post_quotes(
        post_key.clone(),
        Vec::new(), // No omit labels.
        &[ExpectEvent {
            key: quote_key.clone(),
            kind: ExpectEventKind::Post {
                text: quote_text.into(),
                quote: Some(post_key.clone()),
                reply: None,
            },
        }],
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            ExpectHint::Labels {
                post: quote_key.clone(),
                values: labels.clone(),
            },
        ],
    )
    .await;

    // With filtering the quote should not be returned.
    post_quotes(
        post_key,
        vec![label],
        &[], // Labelled quote is filtered out.
        // NOTE: we still get the labels because the pipeline filter out the
        // quotes after it hydrates and adds all these event hints. Not ideal.
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            ExpectHint::Labels {
                post: quote_key,
                values: labels,
            },
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_does_not_include_deleted_quotes() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    let quote_text = "Quoted myself";
    client.quote(post_key.clone(), quote_text, current_timestamp());
    let quote_key = client.get_last_event_key();
    client.submit_events().await;

    // No label filtering should show the quote.
    post_quotes(
        post_key.clone(),
        Vec::new(), // No omit labels.
        &[ExpectEvent {
            key: quote_key.clone(),
            kind: ExpectEventKind::Post {
                text: quote_text.into(),
                quote: Some(post_key.clone()),
                reply: None,
            },
        }],
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;

    client.delete_key(quote_key, current_timestamp());
    client.submit_events().await;

    // With filtering the quote should not be returned.
    post_quotes(
        post_key,
        Vec::new(),
        &[],        // Deleted quote is filtered out.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_does_not_include_quotes_by_blocked_users() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    let mut other_client = TestClient::new().await;
    let quote_text = "Quoted";
    other_client.quote(post_key.clone(), quote_text, current_timestamp());
    let quote_key = other_client.get_last_event_key();
    other_client.submit_events().await;

    // With blocking any identity we expect the quote to be there.
    let response =
        get_post_quotes(client.request_with_auth(GetPostQuotesRequest {
            event_key: Some(post_key.clone()),
            page_params: None,
            omit_labels: Vec::new(),
        }))
        .await;
    expect_events(
        &response.event_bundles,
        &[ExpectEvent {
            key: quote_key.clone(),
            kind: ExpectEventKind::Post {
                text: quote_text.into(),
                quote: Some(post_key.clone()),
                reply: None,
            },
        }],
    );
    expect_hints(
        &response.event_hints,
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            ExpectHint::Identity(other_client.identity().to_owned()),
        ],
    );

    // Block the identity.
    client.block_identity(
        other_client.identity().to_owned(),
        current_timestamp(),
    );
    client.submit_events().await;

    // With filtering the quote should not be returned.
    let response =
        get_post_quotes(client.request_with_auth(GetPostQuotesRequest {
            event_key: Some(post_key.clone()),
            page_params: None,
            omit_labels: Vec::new(),
        }))
        .await;
    // Quote by blocked identity is filtered out.
    expect_events(&response.event_bundles, &[]);
    expect_hints(
        &response.event_hints,
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            // We get the identity hint of the other client as the blocked
            // filtering is done after the collection of identities.
            ExpectHint::Identity(other_client.identity().to_owned()),
        ],
    );
}

#[tokio::test]
async fn get_post_quotes_no_quotes() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    post_quotes(
        post_key,
        Vec::new(), // No omit labels.
        &[],        // No quotes.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_post_not_found() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.pending.clear(); // Not submitting post.

    let mut other_client = TestClient::new().await;
    other_client.quote(post_key.clone(), "Quoted", current_timestamp());
    other_client.submit_events().await;

    post_quotes(
        post_key,
        Vec::new(), // No omit labels.
        &[],        // No quotes.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_post_deleted_after_quote() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    let mut other_client = TestClient::new().await;
    other_client.quote(post_key.clone(), "Quoted", current_timestamp());
    other_client.submit_events().await;

    client.delete_key(post_key.clone(), current_timestamp());
    client.submit_events().await;

    post_quotes(
        post_key,
        Vec::new(), // No omit labels.
        &[],        // No quotes.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_post_deleted_before_quote() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.delete_key(post_key.clone(), current_timestamp());
    client.submit_events().await;

    let mut other_client = TestClient::new().await;
    other_client.quote(post_key.clone(), "Quoted", current_timestamp());
    other_client.submit_events().await;

    post_quotes(
        post_key,
        Vec::new(), // No omit labels.
        &[],        // No quotes.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_post_author_banned() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    set_ban_status(client.identity(), true).await;

    post_quotes(
        post_key,
        Vec::new(), // No omit labels.
        &[],        // No quotes.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_quote_author_banned() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    let mut other_client = TestClient::new().await;
    other_client.quote(post_key.clone(), "Quoted", current_timestamp());
    other_client.submit_events().await;

    set_ban_status(other_client.identity(), true).await;

    post_quotes(
        post_key,
        Vec::new(), // No omit labels.
        &[],        // No quotes.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_quotes_pagination() {
    let mut client = TestClient::new().await;
    let now = current_timestamp();
    client.post_text("Text", now - 3_000);
    let post_key = client.get_last_event_key();
    client.quote(post_key.clone(), "Quote 2", now - 1_000);
    let quote2_key = client.get_last_event_key();
    client.quote(post_key.clone(), "Quote 1", now - 2_000);
    let quote1_key = client.get_last_event_key();
    client.quote(post_key.clone(), "Quote 3", now);
    let quote3_key = client.get_last_event_key();
    client.quote(post_key.clone(), "Quote 4", now);
    let quote4_key = client.get_last_event_key();
    client.quote(post_key.clone(), "Quote 5", now);
    let quote5_key = client.get_last_event_key();
    client.submit_events().await;

    let mut expected_events = vec![
        ExpectEvent {
            key: quote1_key.clone(),
            kind: ExpectEventKind::Post {
                text: "Quote 1".into(),
                quote: Some(post_key.clone()),
                reply: None,
            },
        },
        ExpectEvent {
            key: quote2_key.clone(),
            kind: ExpectEventKind::Post {
                text: "Quote 2".into(),
                quote: Some(post_key.clone()),
                reply: None,
            },
        },
        ExpectEvent {
            key: quote3_key.clone(),
            kind: ExpectEventKind::Post {
                text: "Quote 3".into(),
                quote: Some(post_key.clone()),
                reply: None,
            },
        },
        ExpectEvent {
            key: quote4_key.clone(),
            kind: ExpectEventKind::Post {
                text: "Quote 4".into(),
                quote: Some(post_key.clone()),
                reply: None,
            },
        },
        ExpectEvent {
            key: quote5_key.clone(),
            kind: ExpectEventKind::Post {
                text: "Quote 5".into(),
                quote: Some(post_key.clone()),
                reply: None,
            },
        },
    ];
    expected_events.reverse();

    post_quotes(
        post_key.clone(),
        Vec::new(), // No omit labels.
        &expected_events,
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;

    // Forward.
    let mut page_info: Option<PageInfo> = None;
    let mut expected_iter = expected_events.iter();
    while let Some(expected) = expected_iter.next() {
        let response =
            get_post_quotes(tonic::Request::new(GetPostQuotesRequest {
                event_key: Some(post_key.clone()),
                page_params: Some(PageParams {
                    limit: Some(1),
                    backward_token: None,
                    forward_token: page_info.take().map(|i| i.end_cursor),
                }),
                omit_labels: Vec::new(),
            }))
            .await;

        expect_events(&response.event_bundles, slice::from_ref(expected));

        page_info = response.page_info;
        let page_info = page_info.as_ref().unwrap();
        assert_eq!(
            page_info.has_previous_page,
            expected_iter.len() != (expected_events.len() - 1)
        );
        assert_eq!(page_info.has_next_page, expected_iter.len() >= 1);
    }
    assert!(!page_info.as_ref().unwrap().has_next_page);

    // Backward.
    let mut expected_iter = expected_events.iter().rev();
    let _ = expected_iter.next(); // Skip first (previously last) result.
    while let Some(expected) = expected_iter.next() {
        let response =
            get_post_quotes(tonic::Request::new(GetPostQuotesRequest {
                event_key: Some(post_key.clone()),
                page_params: Some(PageParams {
                    limit: Some(1),
                    backward_token: page_info.take().map(|i| i.start_cursor),
                    forward_token: None,
                }),
                omit_labels: Vec::new(),
            }))
            .await;

        expect_events(&response.event_bundles, slice::from_ref(expected));

        page_info = response.page_info;
        let page_info = page_info.as_ref().unwrap();
        assert_eq!(page_info.has_previous_page, expected_iter.len() >= 1);
        assert_eq!(
            page_info.has_next_page,
            expected_iter.len() != (expected_events.len() - 1)
        );
    }
    assert!(!page_info.as_ref().unwrap().has_previous_page);
}

pub async fn post_quotes(
    post: EventKey,
    omit_labels: Vec<String>,
    expected: &[ExpectEvent<'_>],
    hints: Vec<ExpectHint>,
) {
    let response = get_post_quotes(tonic::Request::new(GetPostQuotesRequest {
        event_key: Some(post),
        page_params: None,
        omit_labels,
    }))
    .await;
    expect_events(&response.event_bundles, expected);
    expect_hints(&response.event_hints, hints);
    assert!(!response.page_info.map(|i| i.has_next_page).unwrap_or(false));
}

async fn get_post_quotes(
    request: tonic::Request<GetPostQuotesRequest>,
) -> GetFeedResponse {
    connect_feeds()
        .await
        .get_post_quotes(request)
        .await
        .expect("failed to get quoutes for post")
        .into_inner()
}

#[tokio::test]
async fn get_post_reposts_self_repost() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.repost_key(post_key.clone(), current_timestamp());
    let repost_key = client.get_last_event_key();
    client.submit_events().await;

    post_reposts(
        post_key.clone(),
        &[ExpectEvent {
            key: repost_key,
            kind: ExpectEventKind::Repost {
                post: post_key.clone(),
            },
        }],
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_reposts_returns_profile_events() {
    let mut client = TestClient::new().await;
    client.profile_update(
        ProfileUpdate {
            name: Some(random_string()),
            avatar: None,
            banner: None,
            description: None,
            alias: None,
        },
        current_timestamp(),
    );
    let profile_key = client.get_last_event_key();
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.repost_key(post_key.clone(), current_timestamp());
    let repost_key = client.get_last_event_key();
    client.submit_events().await;

    post_reposts(
        post_key.clone(),
        &[ExpectEvent {
            key: repost_key,
            kind: ExpectEventKind::Repost {
                post: post_key.clone(),
            },
        }],
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            ExpectHint::Profile(profile_key),
        ],
    )
    .await;
}

#[tokio::test]
async fn get_post_reposts_multiple_reposts() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();

    let mut expected_events = Vec::with_capacity(3);
    let mut expected_hints = Vec::with_capacity(expected_events.len() + 2);
    expected_hints.push(ExpectHint::moderator_identity());
    for mut client in [client, TestClient::new().await, TestClient::new().await]
    {
        let identity = client.identity().to_owned();
        client.repost_key(post_key.clone(), current_timestamp());
        let repost_key = client.get_last_event_key();
        client.submit_events().await;

        expected_events.push(ExpectEvent {
            key: repost_key,
            kind: ExpectEventKind::Repost {
                post: post_key.clone(),
            },
        });
        expected_hints.push(ExpectHint::Identity(identity));
    }
    expected_events.reverse();

    post_reposts(post_key, &expected_events, expected_hints).await;
}

#[tokio::test]
async fn get_post_reposts_does_not_include_deleted_reposts() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.repost_key(post_key.clone(), current_timestamp());
    let repost_key = client.get_last_event_key();
    client.submit_events().await;

    post_reposts(
        post_key.clone(),
        &[ExpectEvent {
            key: repost_key.clone(),
            kind: ExpectEventKind::Repost {
                post: post_key.clone(),
            },
        }],
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
        ],
    )
    .await;

    client.delete_key(repost_key, current_timestamp());
    client.submit_events().await;

    post_reposts(
        post_key,
        &[],        // Deleted repost is filtered out.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_reposts_does_not_include_reposts_by_blocked_users() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    let mut other_client = TestClient::new().await;
    other_client.repost_key(post_key.clone(), current_timestamp());
    let repost_key = other_client.get_last_event_key();
    other_client.submit_events().await;

    // Without blocking any identity we expect the repost to be there.
    let response =
        get_post_reposts(client.request_with_auth(GetPostRepostsRequest {
            event_key: Some(post_key.clone()),
            page_params: None,
        }))
        .await;
    expect_events(
        &response.event_bundles,
        &[ExpectEvent {
            key: repost_key.clone(),
            kind: ExpectEventKind::Repost {
                post: post_key.clone(),
            },
        }],
    );
    expect_hints(
        &response.event_hints,
        vec![
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            ExpectHint::Identity(other_client.identity().to_owned()),
        ],
    );

    // Block the identity.
    client.block_identity(
        other_client.identity().to_owned(),
        current_timestamp(),
    );
    client.submit_events().await;

    let response =
        get_post_reposts(client.request_with_auth(GetPostRepostsRequest {
            event_key: Some(post_key.clone()),
            page_params: None,
        }))
        .await;
    // Repost by blocked identity is filtered out.
    expect_events(&response.event_bundles, &[]);
    expect_hints(
        &response.event_hints,
        vec![
            // We still get the hints as the blocked filtering is done after
            // the hydration.
            ExpectHint::moderator_identity(),
            ExpectHint::Identity(client.identity().to_owned()),
            ExpectHint::Identity(other_client.identity().to_owned()),
        ],
    );
}

#[tokio::test]
async fn get_post_reposts_no_reposts() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    post_reposts(
        post_key,
        &[],        // No reposts.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_reposts_post_not_found() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.pending.clear(); // Not submitting post.

    let mut other_client = TestClient::new().await;
    other_client.repost_key(post_key.clone(), current_timestamp());
    other_client.submit_events().await;

    post_reposts(
        post_key,
        &[],        // No reposts.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_reposts_post_deleted_after_repost() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    let mut other_client = TestClient::new().await;
    other_client.repost_key(post_key.clone(), current_timestamp());
    other_client.submit_events().await;

    client.delete_key(post_key.clone(), current_timestamp());
    client.submit_events().await;

    post_reposts(
        post_key,
        &[],        // No reposts.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_reposts_post_deleted_before_repost() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.delete_key(post_key.clone(), current_timestamp());
    client.submit_events().await;

    let mut other_client = TestClient::new().await;
    other_client.repost_key(post_key.clone(), current_timestamp());
    other_client.submit_events().await;

    post_reposts(
        post_key,
        &[],        // No reposts.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_reposts_post_author_banned() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    set_ban_status(client.identity(), true).await;

    post_reposts(
        post_key,
        &[],        // No reposts.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_reposts_repost_author_banned() {
    let mut client = TestClient::new().await;
    client.post_text("Text", current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    let mut other_client = TestClient::new().await;
    other_client.repost_key(post_key.clone(), current_timestamp());
    other_client.submit_events().await;

    set_ban_status(other_client.identity(), true).await;

    post_reposts(
        post_key,
        &[],        // No reposts.
        Vec::new(), // No hints.
    )
    .await;
}

#[tokio::test]
async fn get_post_reposts_pagination() {
    let mut client = TestClient::new().await;
    let now = current_timestamp();
    client.post_text("Text", now - 5_000);
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    let mut expected_events = Vec::with_capacity(5);
    let mut expected_hints = Vec::with_capacity(expected_events.len() + 2);
    expected_hints.push(ExpectHint::moderator_identity());
    expected_hints.push(ExpectHint::Identity(client.identity().to_owned()));
    for age_seconds in 0..5 {
        let mut other_client = TestClient::new().await;
        other_client.repost_key(post_key.clone(), now - age_seconds * 1_000);
        let repost_key = other_client.get_last_event_key();
        other_client.submit_events().await;
        expected_events.push(ExpectEvent {
            key: repost_key,
            kind: ExpectEventKind::Repost {
                post: post_key.clone(),
            },
        });
        expected_hints
            .push(ExpectHint::Identity(other_client.identity().to_owned()));
    }

    post_reposts(post_key.clone(), &expected_events, expected_hints).await;

    // Forward.
    let mut page_info: Option<PageInfo> = None;
    let mut expected_iter = expected_events.iter();
    while let Some(expected) = expected_iter.next() {
        let response =
            get_post_reposts(tonic::Request::new(GetPostRepostsRequest {
                event_key: Some(post_key.clone()),
                page_params: Some(PageParams {
                    limit: Some(1),
                    backward_token: None,
                    forward_token: page_info.take().map(|i| i.end_cursor),
                }),
            }))
            .await;

        expect_events(&response.event_bundles, slice::from_ref(expected));

        page_info = response.page_info;
        let page_info = page_info.as_ref().unwrap();
        assert_eq!(
            page_info.has_previous_page,
            expected_iter.len() != (expected_events.len() - 1)
        );
        assert_eq!(page_info.has_next_page, expected_iter.len() >= 1);
    }
    assert!(!page_info.as_ref().unwrap().has_next_page);

    // Backward.
    let mut expected_iter = expected_events.iter().rev();
    let _ = expected_iter.next(); // Skip first (previously last) result.
    while let Some(expected) = expected_iter.next() {
        let response =
            get_post_reposts(tonic::Request::new(GetPostRepostsRequest {
                event_key: Some(post_key.clone()),
                page_params: Some(PageParams {
                    limit: Some(1),
                    backward_token: page_info.take().map(|i| i.start_cursor),
                    forward_token: None,
                }),
            }))
            .await;

        expect_events(&response.event_bundles, slice::from_ref(expected));

        page_info = response.page_info;
        let page_info = page_info.as_ref().unwrap();
        assert_eq!(page_info.has_previous_page, expected_iter.len() >= 1);
        assert_eq!(
            page_info.has_next_page,
            expected_iter.len() != (expected_events.len() - 1)
        );
    }
    assert!(!page_info.as_ref().unwrap().has_previous_page);
}

pub async fn post_reposts(
    post: EventKey,
    expected: &[ExpectEvent<'_>],
    hints: Vec<ExpectHint>,
) {
    let response =
        get_post_reposts(tonic::Request::new(GetPostRepostsRequest {
            event_key: Some(post),
            page_params: None,
        }))
        .await;
    expect_events(&response.event_bundles, expected);
    expect_hints(&response.event_hints, hints);
    assert!(!response.page_info.map(|i| i.has_next_page).unwrap_or(false));
}

async fn get_post_reposts(
    request: tonic::Request<GetPostRepostsRequest>,
) -> GetFeedResponse {
    connect_feeds()
        .await
        .get_post_reposts(request)
        .await
        .expect("failed to get reposts for post")
        .into_inner()
}

#[tokio::test]
async fn explore_feed_exists() {
    let mut feeds = connect_feeds().await;

    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    client.post_text("Post 2", current_timestamp());
    client.submit_events().await;

    let request = GetExploreFeedRequest {
        identity: None,
        page_params: None,
        omit_labels: Vec::new(),
        sort_by: Some(SortPostsBy::Top.into()),
    };
    let result = feeds.get_explore_feed(request).await.unwrap().into_inner();

    assert!(result.event_bundles.len() >= 2);
    // NOTE: because the global feed contains all posts made it's difficult to
    // test it without isolation, which we don't have between tests or between
    // test runs.
}

#[tokio::test]
async fn explore_feed_excludes_reposts() {
    let mut feeds = connect_feeds().await;

    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post_key = client.get_last_event_key();
    client.repost_key(post_key.clone(), current_timestamp());
    let repost_key = client.get_last_event_key();
    client.submit_events().await;

    let request = GetExploreFeedRequest {
        identity: None,
        page_params: None,
        omit_labels: Vec::new(),
        sort_by: Some(SortPostsBy::Latest.into()),
    };
    let result = feeds.get_explore_feed(request).await.unwrap().into_inner();

    let keys: Vec<EventKey> = result
        .event_bundles
        .iter()
        .map(|event| {
            Event::decode(&*event.signed_event.as_ref().unwrap().event_bytes)
                .unwrap()
                .key
                .unwrap()
        })
        .collect();
    // Both are the newest Feed events, but only the post should be shown.
    assert!(keys.contains(&post_key), "post missing: {keys:#?}");
    assert!(!keys.contains(&repost_key), "repost shown: {keys:#?}");
}

#[tokio::test]
async fn regresion_2749() {
    // Posts with a timestamp in the future are excluded from the feed otherwise
    // it's possible to post something in the far future and always have it show
    // up at the top of the feed.

    let mut feeds = connect_feeds().await;

    let mut client = TestClient::new().await;
    let timestamp = 32503683660;
    client.post_text("Future post", timestamp);
    let post_key = client.get_last_event_key();
    client.submit_events().await;

    let request = GetExploreFeedRequest {
        identity: None,
        page_params: None,
        omit_labels: Vec::new(),
        sort_by: Some(SortPostsBy::Latest.into()),
    };
    let result = feeds.get_explore_feed(request).await.unwrap().into_inner();

    let keys: Vec<EventKey> = result
        .event_bundles
        .iter()
        .map(|event| {
            Event::decode(&*event.signed_event.as_ref().unwrap().event_bytes)
                .unwrap()
                .key
                .unwrap()
        })
        .collect();
    eprintln!("future post: {post_key:?}");
    assert!(!keys.contains(&post_key), "future post shown: {keys:#?}");
}

#[tokio::test]
async fn explore_feed_excludes_grayjay() {
    let mut feeds = connect_feeds().await;

    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post_key = client.get_last_event_key();

    let mut grayjay_keys = Vec::new();
    for app_id in ["com.futo.platformplayer", "com.futo.platformplayer.d"] {
        let content = Content {
            content_body: Some(ContentBody::Post(Post {
                text: format!("Post from {app_id}"),
                ..Default::default()
            })),
        };
        let (content_bytes, digest) = content_with_digest(content);
        let mut event = client.make_event(
            COLLECTION_FEED,
            client.previous_signature(),
            client.previous_root(),
            digest,
            current_timestamp(),
        );
        event.application = Some(Application {
            name: "Grayjay".to_owned(),
            id: app_id.to_owned(),
            version: "v1".to_owned(),
            url: "https://grayjay.app".to_owned(),
        });
        grayjay_keys.push(event.key.clone().unwrap());
        client.push_event_bundle2(event, content_bytes);
    }
    client.submit_events().await;

    let request = GetExploreFeedRequest {
        identity: None,
        page_params: None,
        omit_labels: Vec::new(),
        sort_by: Some(SortPostsBy::Latest.into()),
    };
    let result = feeds.get_explore_feed(request).await.unwrap().into_inner();

    let keys: Vec<EventKey> = result
        .event_bundles
        .iter()
        .map(|event| {
            Event::decode(&*event.signed_event.as_ref().unwrap().event_bytes)
                .unwrap()
                .key
                .unwrap()
        })
        .collect();
    assert!(keys.contains(&post_key), "post missing: {keys:#?}");
    for grayjay_key in &grayjay_keys {
        assert!(!keys.contains(grayjay_key), "grayjay post shown: {keys:#?}");
    }
}

#[tokio::test]
async fn following_feed_empty() {
    let mut client = TestClient::new().await;
    client.submit_events().await;
    let follower = client.identity();

    // Not following anyone and hasn't made any posts themselves, so no results.
    following_feed(follower, &[]).await;
}

#[tokio::test]
async fn following_feed_includes_own_posts() {
    let mut client = TestClient::new().await;

    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;
    let follower = client.identity();

    following_feed(follower, &[post1_key]).await;
}

#[tokio::test]
async fn following_feed_excludes_own_reposts() {
    let mut client = TestClient::new().await;

    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.repost_key(post1_key.clone(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    following_feed(follower, &[post1_key]).await;
}

#[tokio::test]
async fn following_feed_includes_posts_by_followee() {
    let mut client = TestClient::new().await;

    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;
    let followee = client.identity();

    let mut client = TestClient::new().await;
    client.follow_identity(followee.to_owned(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    following_feed(follower, &[post1_key]).await;
}

#[tokio::test]
async fn following_feed_ordering() {
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.post_text("Post 2", current_timestamp());
    let post2_key = client.get_last_event_key();
    client.submit_events().await;
    let followee = client.identity();

    let mut client = TestClient::new().await;
    client.follow_identity(followee.to_owned(), current_timestamp());
    client.thumbs_up(post2_key.clone(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    following_feed(follower, &[post2_key, post1_key]).await;
}

#[tokio::test]
async fn following_feed_pagination() {
    // Followee 1, post 0 and 1.
    let mut client1 = TestClient::new().await;
    client1.post_text("Post 0", current_timestamp());
    let post0_key = client1.get_last_event_key();
    client1.post_text("Post 1", current_timestamp());
    let post1_key = client1.get_last_event_key();
    client1.submit_events().await;
    let followee1 = client1.identity().to_owned();

    // Followee 2, post 2.
    let mut client2 = TestClient::new().await;
    client2.post_text("Post 2", current_timestamp());
    let post2_key = client2.get_last_event_key();
    client2.submit_events().await;
    let followee2 = client2.identity().to_owned();

    // Follower, post 3.
    let mut client3 = TestClient::new().await;
    client3.post_text("Post 3", current_timestamp());
    let post3_key = client3.get_last_event_key();
    client3.follow_identity(followee1, current_timestamp());
    client3.follow_identity(followee2, current_timestamp());
    client3.submit_events().await;
    let follower = client3.identity().to_owned();

    // Post 0, 1 reaction.
    client2.thumbs_up(post0_key.clone(), current_timestamp());
    // Post 1, 1 reaction.
    client3.thumbs_up(post1_key.clone(), current_timestamp());
    // Post 2, 2 reactions.
    client3.thumbs_up(post2_key.clone(), current_timestamp());
    client2.thumbs_up(post2_key.clone(), current_timestamp());
    // Post 3, 3 reactions.
    client3.thumbs_up(post3_key.clone(), current_timestamp());
    client2.thumbs_up(post3_key.clone(), current_timestamp());
    client1.thumbs_up(post3_key.clone(), current_timestamp());
    client1.submit_events().await;
    client2.submit_events().await;
    client3.submit_events().await;

    let mut feeds = connect_feeds().await;

    // Forward.
    let mut page_info: Option<PageInfo> = None;
    let mut expected_iter = [
        post3_key.clone(),
        post2_key.clone(),
        post1_key.clone(),
        post0_key,
    ]
    .into_iter();
    while let Some(expected) = expected_iter.next() {
        let request = async {
            let request = GetFollowingFeedRequest {
                follower_identity: follower.clone(),
                page_params: Some(PageParams {
                    limit: Some(1),
                    backward_token: None,
                    forward_token: page_info.take().map(|i| i.end_cursor),
                }),
                omit_labels: Vec::new(),
                sort_by: Some(SortPostsBy::Top.into()),
            };
            let response = feeds
                .get_following_feed(request)
                .await
                .unwrap()
                .into_inner();
            page_info = response.page_info.clone();
            response
        };
        explore_feed(request, &[expected]).await;

        let page_info = page_info.as_ref().unwrap();
        assert_eq!(page_info.has_previous_page, expected_iter.len() != 3);
        assert_eq!(page_info.has_next_page, expected_iter.len() >= 1);
    }
    assert!(!page_info.as_ref().unwrap().has_next_page);

    // Backward.
    eprintln!("Backward:");
    let mut expected_iter = [post1_key, post2_key, post3_key].into_iter();
    while let Some(expected) = expected_iter.next() {
        let request = async {
            let request = GetFollowingFeedRequest {
                follower_identity: follower.clone(),
                page_params: Some(PageParams {
                    limit: Some(1),
                    backward_token: page_info.take().map(|i| i.start_cursor),
                    forward_token: None,
                }),
                omit_labels: Vec::new(),
                sort_by: Some(SortPostsBy::Top.into()),
            };
            let response = feeds
                .get_following_feed(request)
                .await
                .unwrap()
                .into_inner();
            page_info = response.page_info.clone();
            response
        };
        explore_feed(request, &[expected]).await;

        let page_info = page_info.as_ref().unwrap();
        assert_eq!(page_info.has_previous_page, expected_iter.len() >= 1);
        assert_eq!(page_info.has_next_page, true);
    }
    assert!(!page_info.as_ref().unwrap().has_previous_page);
}

pub(crate) async fn following_feed(for_identity: &str, expected: &[EventKey]) {
    eprintln!("for_identity: {for_identity:?}");
    let request = async {
        let mut feeds = connect_feeds().await;
        let request = GetFollowingFeedRequest {
            follower_identity: for_identity.to_owned(),
            page_params: None,
            omit_labels: Vec::new(),
            sort_by: Some(SortPostsBy::Top.into()),
        };
        feeds
            .get_following_feed(request)
            .await
            .unwrap()
            .into_inner()
    };
    explore_feed(request, expected).await
}

#[tokio::test]
async fn recommended_feed_empty() {
    let mut client = TestClient::new().await;
    client.submit_events().await;
    let follower = client.identity();

    // Not following anyone and hasn't made any posts themselves, so no results.
    recommended_feed(follower, &[]).await;
}

#[tokio::test]
async fn recommended_feed_does_not_include_own_posts() {
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[]).await;
}

#[tokio::test]
async fn recommended_feed_includes_posts_by_followee() {
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;
    let followee = client.identity();

    let mut client = TestClient::new().await;
    client.follow_identity(followee.to_owned(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[post1_key]).await;
}

#[tokio::test]
async fn recommended_feed_does_not_include_posts_reacted_self() {
    // NOTE: not following this identity.
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;

    let mut client = TestClient::new().await;
    client.thumbs_up(post1_key.clone(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[]).await;
}

#[tokio::test]
async fn recommended_feed_does_not_include_own_posts_even_with_followee_interaction()
 {
    let mut follower_client = TestClient::new().await;
    follower_client.post_text("Post 1", current_timestamp());
    let post1_key = follower_client.get_last_event_key();
    follower_client.submit_events().await;

    let mut followee_client = TestClient::new().await;
    followee_client.thumbs_up(post1_key.clone(), current_timestamp());
    followee_client.submit_events().await;
    let followee = followee_client.identity();

    follower_client.follow_identity(followee.to_owned(), current_timestamp());
    follower_client.submit_events().await;
    let follower = follower_client.identity();

    recommended_feed(follower, &[]).await;
}

#[tokio::test]
async fn recommended_feed_includes_posts_reacted_by_followee() {
    // NOTE: not following this identity.
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;

    let mut client = TestClient::new().await;
    client.thumbs_up(post1_key.clone(), current_timestamp());
    client.submit_events().await;
    let followee = client.identity();

    let mut client = TestClient::new().await;
    client.follow_identity(followee.to_owned(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[post1_key]).await;
}

#[tokio::test]
async fn recommended_feed_does_not_include_posts_reposted_self() {
    // NOTE: not following this identity.
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;

    let mut client = TestClient::new().await;
    client.repost_key(post1_key.clone(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[]).await;
}

#[tokio::test]
async fn recommended_feed_includes_posts_reposted_by_followee() {
    // NOTE: not following this identity.
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;

    let mut client = TestClient::new().await;
    client.repost_key(post1_key.clone(), current_timestamp());
    client.submit_events().await;
    let followee = client.identity();

    let mut client = TestClient::new().await;
    client.follow_identity(followee.to_owned(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[post1_key]).await;
}

#[tokio::test]
async fn recommended_feed_does_not_include_posts_quoted_self() {
    // NOTE: not following this identity.
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;

    let mut client = TestClient::new().await;
    client.quote(post1_key.clone(), "Reply 1", current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[]).await;
}

#[tokio::test]
async fn recommended_feed_includes_posts_quoted_by_followee() {
    // NOTE: not following this identity.
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;

    let mut client = TestClient::new().await;
    client.quote(post1_key.clone(), "Reply 1", current_timestamp());
    let reply1_key = client.get_last_event_key();
    client.submit_events().await;
    let followee = client.identity();

    let mut client = TestClient::new().await;
    client.follow_identity(followee.to_owned(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[post1_key, reply1_key]).await;
}

#[tokio::test]
async fn recommended_feed_does_not_include_posts_replies_self() {
    // NOTE: not following this identity.
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;

    let mut client = TestClient::new().await;
    client.reply(post1_key.clone(), "Reply 1", current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[]).await;
}

#[tokio::test]
async fn recommended_feed_includes_posts_replies_by_followee() {
    // NOTE: not following this identity.
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;

    let mut client = TestClient::new().await;
    client.reply(post1_key.clone(), "Reply 1", current_timestamp());
    let reply1_key = client.get_last_event_key();
    client.submit_events().await;
    let followee = client.identity();

    let mut client = TestClient::new().await;
    client.follow_identity(followee.to_owned(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[post1_key, reply1_key]).await;
}

#[tokio::test]
async fn recommended_feed_ordering() {
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.post_text("Post 2", current_timestamp());
    let post2_key = client.get_last_event_key();
    client.submit_events().await;
    let followee = client.identity();

    let mut client = TestClient::new().await;
    client.follow_identity(followee.to_owned(), current_timestamp());
    client.thumbs_up(post2_key.clone(), current_timestamp());
    client.submit_events().await;
    let follower = client.identity();

    recommended_feed(follower, &[post2_key, post1_key]).await;
}

#[tokio::test]
async fn recommended_feed_pagination() {
    // Followee 1, post 0 and 1.
    let mut client1 = TestClient::new().await;
    client1.post_text("Post 0", current_timestamp());
    let post0_key = client1.get_last_event_key();
    client1.post_text("Post 1", current_timestamp());
    let post1_key = client1.get_last_event_key();
    client1.submit_events().await;
    let followee1 = client1.identity().to_owned();

    // Followee 2, post 2.
    let mut client2 = TestClient::new().await;
    client2.post_text("Post 2", current_timestamp());
    let post2_key = client2.get_last_event_key();
    client2.submit_events().await;
    let followee2 = client2.identity().to_owned();

    // Follower, post 3.
    let mut client3 = TestClient::new().await;
    client3.post_text("Post 3", current_timestamp());
    let post3_key = client3.get_last_event_key();
    client3.follow_identity(followee1, current_timestamp());
    client3.follow_identity(followee2, current_timestamp());
    client3.submit_events().await;
    let follower = client3.identity().to_owned();

    // Post 0, 1 reaction.
    client2.thumbs_up(post0_key.clone(), current_timestamp());
    // Post 1, 1 reaction.
    client3.thumbs_up(post1_key.clone(), current_timestamp());
    // Post 2, 2 reactions.
    client3.thumbs_up(post2_key.clone(), current_timestamp());
    client2.thumbs_up(post2_key.clone(), current_timestamp());
    // Post 3, 3 reactions.
    client3.thumbs_up(post3_key.clone(), current_timestamp());
    client2.thumbs_up(post3_key.clone(), current_timestamp());
    client1.thumbs_up(post3_key.clone(), current_timestamp());
    client1.submit_events().await;
    client2.submit_events().await;
    client3.submit_events().await;

    let mut feeds = connect_feeds().await;

    // Forward.
    let mut page_info: Option<PageInfo> = None;
    let mut expected_iter = [
        post3_key.clone(),
        post2_key.clone(),
        post1_key.clone(),
        post0_key.clone(),
    ]
    .into_iter();
    while let Some(expected) = expected_iter.next() {
        let request = async {
            let request = GetFollowingFeedRequest {
                follower_identity: follower.clone(),
                page_params: Some(PageParams {
                    limit: Some(1),
                    backward_token: None,
                    forward_token: page_info.take().map(|i| i.end_cursor),
                }),
                omit_labels: Vec::new(),
                sort_by: Some(SortPostsBy::Top.into()),
            };
            let response = feeds
                .get_following_feed(request)
                .await
                .unwrap()
                .into_inner();
            page_info = response.page_info.clone();
            response
        };
        explore_feed(request, &[expected]).await;

        let page_info = page_info.as_ref().unwrap();
        assert_eq!(page_info.has_previous_page, expected_iter.len() != 3);
        assert_eq!(page_info.has_next_page, expected_iter.len() >= 1);
    }
    assert!(!page_info.as_ref().unwrap().has_next_page);

    // Backward.
    eprintln!("Backward:");
    let mut expected_iter = [post1_key, post2_key, post3_key].into_iter();
    while let Some(expected) = expected_iter.next() {
        let request = async {
            let request = GetFollowingFeedRequest {
                follower_identity: follower.clone(),
                page_params: Some(PageParams {
                    limit: Some(1),
                    backward_token: page_info.take().map(|i| i.start_cursor),
                    forward_token: None,
                }),
                omit_labels: Vec::new(),
                sort_by: Some(SortPostsBy::Top.into()),
            };
            let response = feeds
                .get_following_feed(request)
                .await
                .unwrap()
                .into_inner();
            page_info = response.page_info.clone();
            response
        };
        explore_feed(request, &[expected]).await;

        let page_info = page_info.as_ref().unwrap();
        assert_eq!(page_info.has_previous_page, expected_iter.len() >= 1);
        assert_eq!(page_info.has_next_page, true);
    }
    assert!(!page_info.as_ref().unwrap().has_previous_page);
}

#[tokio::test]
async fn recommended_feed_includes_metadata() {
    let mut client = TestClient::new().await;
    client.post_text("Post 1", current_timestamp());
    let post1_key = client.get_last_event_key();
    client.submit_events().await;

    let mut client = TestClient::new().await;
    client.thumbs_up(post1_key.clone(), current_timestamp());
    client.reply(post1_key.clone(), "Reply 1", current_timestamp());
    client.submit_events().await;
    let followee = client.identity();

    let mut client = TestClient::new().await;
    client.follow_identity(followee.to_owned(), current_timestamp());
    client.submit_events().await;

    let mut feeds = connect_feeds().await;
    let request = GetFollowingFeedRequest {
        follower_identity: client.identity().to_owned(),
        page_params: None,
        omit_labels: Vec::new(),
        sort_by: Some(SortPostsBy::Top.into()),
    };
    let result = feeds
        .get_recommended_feed(request)
        .await
        .unwrap()
        .into_inner();

    assert_eq!(result.event_bundles.len(), 2);
    let event_bundle = &result.event_bundles[0];
    let content = Content::decode(
        &*event_bundle
            .serialized_content
            .as_ref()
            .unwrap()
            .content_bytes,
    )
    .unwrap();
    if !matches!(&content.content_body, Some(ContentBody::Post(_))) {
        panic!("unexpected event content: {content:?}");
    };

    let event = Event::decode(
        &*event_bundle.signed_event.as_ref().unwrap().event_bytes,
    )
    .unwrap();
    let key = event.key.as_ref().unwrap();
    assert_eq!(key, &post1_key, "expected: {post1_key:?}, event: {event:?}");

    let metadata = event_bundle.meta.as_ref().unwrap();
    assert_eq!(metadata.reply_count, Some(1));
    assert_eq!(metadata.reaction_count, Some(1));
    assert_eq!(metadata.upvote_count, Some(1));
    assert_eq!(metadata.downvote_count, Some(0));
    assert_eq!(
        metadata.emoji_reactions,
        vec![ReactionTally {
            emoji: "👍".to_owned(),
            positive: true,
            count: 1,
        },]
    );
}

pub(crate) async fn recommended_feed(
    for_identity: &str,
    expected: &[EventKey],
) {
    eprintln!("for_identity: {for_identity:?}");
    let request = async {
        let mut feeds = connect_feeds().await;
        let request = GetFollowingFeedRequest {
            follower_identity: for_identity.to_owned(),
            page_params: None,
            omit_labels: Vec::new(),
            sort_by: Some(SortPostsBy::Top.into()),
        };
        feeds
            .get_recommended_feed(request)
            .await
            .unwrap()
            .into_inner()
    };
    explore_feed(request, expected).await
}

async fn explore_feed<Fut>(request: Fut, expected: &[EventKey])
where
    Fut: Future<Output = GetFeedResponse>,
{
    eprintln!("expected: {expected:#?}");
    let result = request.await;
    eprintln!("results: {:#?}", &result.event_bundles);

    assert_eq!(result.event_bundles.len(), expected.len());
    for (event, expected) in result.event_bundles.iter().zip(expected) {
        let content = Content::decode(
            &*event.serialized_content.as_ref().unwrap().content_bytes,
        )
        .unwrap();
        if !matches!(&content.content_body, Some(ContentBody::Post(_))) {
            panic!("unexpected event content: {content:?}");
        };

        let event =
            Event::decode(&*event.signed_event.as_ref().unwrap().event_bytes)
                .unwrap();
        let key = event.key.as_ref().unwrap();
        assert_eq!(key, expected, "expected: {expected:?}, event: {event:?}");
    }
}
