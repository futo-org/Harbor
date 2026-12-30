//! Tests for banned identities.

use std::time::Duration;

use tokio::time::sleep;
use tonic::Code;

use crate::blobs::{get_blob, random_image, test_blob_upload};
use crate::calendar::{counts, get_event, list_attendees};
use crate::feeds::{
    attributed_to_stats, post_about, post_thread, test_get_post,
};
use crate::reactions::get_attributed_to_reaction_counts;
use crate::search_users::expect_searched_users;
use crate::*;

#[tokio::test]
async fn ban_after_identity_creation() {
    let mut client = TestClient::new().await;
    client.submit_events().await;

    set_ban_status(client.identity(), true).await;

    client.post_text("Test", current_timestamp());

    let event_bundles = take(&mut client.pending);
    let response = client
        .event_sync_client
        .put_events(as_identity(
            &client.identity,
            &client.key,
            PutEventsRequest {
                event_bundles: event_bundles.clone(),
            },
        ))
        .await
        .expect("put_events failed")
        .into_inner();

    assert!(response.errors.len() == 1);
    assert!(response.errors[0].message.contains("The caller does not have permission to execute the specified operation: identity is banned on this server"));
}

#[tokio::test]
async fn ban_before_identity_creation() {
    let mut client = TestClient::new().await;

    set_ban_status(client.identity(), true).await;

    let event_bundles = take(&mut client.pending);
    let response = client
        .event_sync_client
        .put_events(as_identity(
            &client.identity,
            &client.key,
            PutEventsRequest {
                event_bundles: event_bundles.clone(),
            },
        ))
        .await
        .expect("put_events failed")
        .into_inner();

    assert!(response.errors.len() == 1);
    assert!(response.errors[0].message.contains("The caller does not have permission to execute the specified operation: identity is banned on this server"));
}

#[tokio::test]
async fn banning_removes_follows() {
    let mut not_banned_client = TestClient::new().await;
    not_banned_client.submit_events().await;
    let not_banned_identity = not_banned_client.identity();

    let mut banned_client = TestClient::new().await;
    banned_client
        .follow_identity(not_banned_identity.to_owned(), current_timestamp());
    banned_client.submit_events().await;
    let banned_identity = banned_client.identity();

    let mut graph_service = graph_service().await;
    let response = graph_service
        .list_followers(ListFollowersRequest {
            identity: not_banned_identity.to_owned(),
            page_params: None,
        })
        .await
        .unwrap()
        .into_inner();
    assert!(response.event_bundles.len() == 1);

    let response = graph_service
        .list_following(ListFollowingRequest {
            identity: banned_identity.to_owned(),
            page_params: None,
        })
        .await
        .unwrap()
        .into_inner();
    assert!(response.event_bundles.len() == 1);

    set_ban_status(banned_identity, true).await;

    let response = graph_service
        .list_followers(ListFollowersRequest {
            identity: not_banned_identity.to_owned(),
            page_params: None,
        })
        .await
        .unwrap()
        .into_inner();
    assert!(response.event_bundles.is_empty());

    let response = graph_service
        .list_following(ListFollowingRequest {
            identity: banned_identity.to_owned(),
            page_params: None,
        })
        .await
        .unwrap()
        .into_inner();
    assert!(response.event_bundles.is_empty());
}

#[tokio::test]
async fn banning_removes_posts() {
    let mut banned_client = TestClient::new().await;
    banned_client.post_text("Hello", current_timestamp());
    banned_client.submit_events().await;
    let banned_identity = banned_client.identity();

    let mut not_banned_client = TestClient::new().await;
    not_banned_client
        .follow_identity(banned_identity.to_owned(), current_timestamp());
    not_banned_client.submit_events().await;
    let not_banned_identity = not_banned_client.identity();

    let mut feeds = connect_feeds().await;
    let request = GetFollowingFeedRequest {
        follower_identity: not_banned_identity.to_owned(),
        page_params: None,
        omit_labels: Vec::new(),
        sort_by: Some(SortPostsBy::Top.into()),
    };
    let response = feeds
        .get_recommended_feed(request.clone())
        .await
        .unwrap()
        .into_inner();
    assert!(response.event_bundles.len() == 1);

    set_ban_status(banned_identity, true).await;

    let response = feeds
        .get_recommended_feed(request.clone())
        .await
        .unwrap()
        .into_inner();
    assert!(response.event_bundles.is_empty());
}

#[tokio::test]
async fn banning_removes_posts_with_attributed_to() {
    let url = format!("https://example.com/{}", random_string());

    let mut client = TestClient::new().await;
    client.post(post_about(&url, "Title", "Ban me"), current_timestamp());
    client.submit_events().await;

    assert_eq!(attributed_to_stats(&url).await.post_count, 1);

    set_ban_status(client.identity(), true).await;

    assert_eq!(attributed_to_stats(&url).await.post_count, 0);
}

#[tokio::test]
async fn banning_removes_posts_with_images() {
    let (banned_post_image, banned_post_image_bytes) = random_image();
    let banned_post_image_blob = banned_post_image.blob.clone().unwrap();

    let mut banned_client = TestClient::new().await;
    let post = Post {
        text: "Hello, World!".to_owned(),
        media: vec![media_image_set(vec![banned_post_image])],
        ..Default::default()
    };
    banned_client.post(post, current_timestamp());
    banned_client.submit_events().await;
    test_blob_upload(&banned_post_image_blob, &banned_post_image_bytes).await;
    let banned_identity = banned_client.identity().to_owned();

    set_ban_status(&banned_identity, true).await;
    prune_blob(vec![banned_post_image_blob]).await;
}

#[tokio::test]
async fn banning_removes_verification_claims_with_images() {
    let (banned_verification_image, banned_verification_image_bytes) =
        random_image();
    let banned_verification_image_blob =
        banned_verification_image.blob.clone().unwrap();

    let mut banned_client = TestClient::new().await;
    let mut claim = github_verification_claim("test");
    claim.media = vec![media_image_set(vec![banned_verification_image])];
    banned_client.verification_claim(claim, current_timestamp());
    banned_client.submit_events().await;
    test_blob_upload(
        &banned_verification_image_blob,
        &banned_verification_image_bytes,
    )
    .await;
    let banned_identity = banned_client.identity().to_owned();

    set_ban_status(&banned_identity, true).await;
    prune_blob(vec![banned_verification_image_blob]).await;
}

#[tokio::test]
async fn banning_removes_profile_updates_with_avatars_and_banners() {
    let (banned_avatar_image, banned_avatar) = random_image();
    let banned_avatar_blob = banned_avatar_image.blob.clone().unwrap();
    let (banned_banner_image, banned_banner) = random_image();
    let banned_banner_blob = banned_banner_image.blob.clone().unwrap();

    let mut banned_client = TestClient::new().await;
    let profile_name = "Bad Bot".to_owned();
    let profile_update = ProfileUpdate {
        name: Some(profile_name.clone()),
        avatar: Some(ImageSet {
            images: vec![banned_avatar_image],
        }),
        banner: Some(ImageSet {
            images: vec![banned_banner_image],
        }),
        description: None,
        alias: None,
    };
    banned_client.profile_update(profile_update, current_timestamp());
    banned_client.submit_events().await;
    test_blob_upload(&banned_avatar_blob, &banned_avatar).await;
    test_blob_upload(&banned_banner_blob, &banned_banner).await;
    let banned_identity = banned_client.identity().to_owned();

    set_ban_status(&banned_identity, true).await;
    prune_blob(vec![banned_avatar_blob, banned_banner_blob]).await;

    expect_searched_users(
        SearchUsersRequest {
            query: profile_name,
            sort_by: None,
            page_params: None,
        },
        Vec::new(),
    )
    .await;
}

#[tokio::test]
async fn banning_removes_reactions() {
    let mut banned_client = TestClient::new().await;

    let mut not_banned_client = TestClient::new().await;
    not_banned_client.post_text("Hello", current_timestamp());
    let post_key = not_banned_client.get_last_event_key();
    not_banned_client.follow_identity(
        banned_client.identity().to_owned(),
        current_timestamp(),
    );
    not_banned_client.submit_events().await;
    let not_banned_identity = not_banned_client.identity();

    banned_client.thumbs_up(post_key, current_timestamp());
    banned_client.submit_events().await;
    let banned_identity = banned_client.identity();

    let mut feeds = connect_feeds().await;
    let request = GetIdentityFeedRequest {
        identity: not_banned_identity.to_owned(),
        page_params: None,
        omit_labels: Vec::new(),
    };
    let response = feeds
        .get_identity_feed(request.clone())
        .await
        .unwrap()
        .into_inner();
    assert_eq!(response.event_bundles.len(), 1);
    assert_eq!(
        response.event_bundles[0]
            .meta
            .as_ref()
            .unwrap()
            .reaction_count,
        Some(1)
    );

    set_ban_status(banned_identity, true).await;

    let response = feeds
        .get_identity_feed(request.clone())
        .await
        .unwrap()
        .into_inner();
    assert_eq!(response.event_bundles.len(), 1);
    assert_eq!(
        response.event_bundles[0]
            .meta
            .as_ref()
            .unwrap()
            .reaction_count,
        Some(0)
    );
}

#[tokio::test]
async fn banning_removes_attributed_to_reactions() {
    let url = format!("https://example.com/{}", random_string());
    let other_url = format!("https://example.com/{}", random_string());

    let mut banned_client = TestClient::new().await;
    banned_client.thumbs_up_to(&url, current_timestamp());
    banned_client.thumbs_down_to(&other_url, current_timestamp());
    banned_client.submit_events().await;

    let mut not_banned_client = TestClient::new().await;
    not_banned_client.thumbs_up_to(&url, current_timestamp());
    not_banned_client.submit_events().await;

    let thumbs_up = |count| ReactionTally {
        emoji: "👍".to_owned(),
        positive: true,
        count,
    };
    let thumbs_down = ReactionTally {
        emoji: "👎".to_owned(),
        positive: false,
        count: 1,
    };
    get_attributed_to_reaction_counts(url.clone(), 2, 0, vec![thumbs_up(2)])
        .await;
    get_attributed_to_reaction_counts(
        other_url.clone(),
        0,
        1,
        vec![thumbs_down],
    )
    .await;

    set_ban_status(banned_client.identity(), true).await;

    // Only the reaction of the banned identity is removed.
    get_attributed_to_reaction_counts(url, 1, 0, vec![thumbs_up(1)]).await;
    get_attributed_to_reaction_counts(other_url, 0, 0, Vec::new()).await;
}

#[tokio::test]
async fn banning_removes_calendar_events_and_rsvps() {
    let mut host = TestClient::new().await;
    host.calendar_event_titled("Meetup", 24, current_timestamp());
    let event_key = host.get_last_event_key();
    host.submit_events().await;

    let mut attendee = TestClient::new().await;
    attendee.rsvp(
        event_key.clone(),
        CalendarEventRsvpStatus::Going,
        current_timestamp(),
    );
    attendee.submit_events().await;

    let event = get_event(&event_key).await.unwrap();
    assert_eq!(counts(&event), (1, 0, 0));

    // A banned attendee no longer counts
    set_ban_status(attendee.identity(), true).await;
    let event = get_event(&event_key).await.unwrap();
    assert_eq!(counts(&event), (0, 0, 0));
    assert_eq!(list_attendees(&event_key, None).await, Vec::<String>::new());

    // A banned host takes their events with them
    set_ban_status(host.identity(), true).await;
    let error = get_event(&event_key).await.unwrap_err();
    assert_eq!(error.code(), tonic::Code::NotFound);
}

#[tokio::test]
async fn banning_removes_replies_reposts_and_quotes() {
    let mut author = TestClient::new().await;
    author.post_text("Post", current_timestamp());
    let post_key = author.get_last_event_key();
    author.submit_events().await;

    let mut other_client = TestClient::new().await;
    let mut banned_client = TestClient::new().await;

    for client in [&mut other_client, &mut banned_client] {
        client.reply(post_key.clone(), "Reply", current_timestamp());
        client.repost_key(post_key.clone(), current_timestamp());
        client.quote(post_key.clone(), "Quote", current_timestamp());
        client.submit_events().await;
    }

    let metadata = |count| EventMetadata {
        reply_count: Some(count),
        reaction_count: Some(0),
        upvote_count: Some(0),
        downvote_count: Some(0),
        emoji_reactions: Vec::new(),
        repost_count: Some(count),
        quote_count: Some(count),
    };
    let hints = vec![
        ExpectHint::moderator_identity(),
        ExpectHint::Identity(author.identity().to_owned()),
    ];
    test_get_post(post_key.clone(), Some(metadata(2)), hints.clone()).await;

    set_ban_status(banned_client.identity(), true).await;

    test_get_post(post_key, Some(metadata(1)), hints).await;
}

// TODO: add more tests:
// block
// notifications?
// pairing session ?
// pairing session claimer?

#[tokio::test]
async fn banning_by_non_moderator_fails() {
    {
        // Ensure the moderator identity exists on the server.
        let (mut moderator, _guard) = TestClient::trusted_moderator().await;
        moderator.submit_events().await;
    }

    let mut client = TestClient::new().await;
    client.submit_events().await;

    let mut not_moderator = TestClient::new().await;
    not_moderator.submit_events().await;

    // Banning should fail.
    let mut request = tonic::Request::new(SetBanStatusRequest {
        target_identity: client.identity().to_owned(),
        banned: true,
    });
    request.metadata_mut().insert(
        "authorization",
        not_moderator.create_auth_token().try_into().unwrap(),
    );

    let status = identity_service()
        .await
        .set_ban_status(request)
        .await
        .unwrap_err();
    assert_eq!(status.code(), Code::PermissionDenied);
    assert_eq!(status.message(), "not a moderator");

    // Client should not be banned.
    let text = "Am I banned?";
    client.post_text(text, current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;
    post_thread(
        post_key.clone(),
        &[ExpectEvent {
            key: post_key,
            kind: ExpectEventKind::Post {
                text: text.into(),
                quote: None,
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
async fn banning_without_auth_fails() {
    {
        // Ensure the moderator identity exists on the server.
        let (mut moderator, _guard) = TestClient::trusted_moderator().await;
        moderator.submit_events().await;
    }

    let mut client = TestClient::new().await;
    client.submit_events().await;

    let mut not_moderator = TestClient::new().await;
    not_moderator.submit_events().await;

    // Banning should fail.
    let request = tonic::Request::new(SetBanStatusRequest {
        target_identity: client.identity().to_owned(),
        banned: true,
    });
    // NOTE: missing auth.

    let status = identity_service()
        .await
        .set_ban_status(request)
        .await
        .unwrap_err();
    assert_eq!(status.code(), Code::Unauthenticated);
    assert_eq!(status.message(), "authentication required");

    // Client should not be banned.
    let text = "Am I banned?";
    client.post_text(text, current_timestamp());
    let post_key = client.get_last_event_key();
    client.submit_events().await;
    post_thread(
        post_key.clone(),
        &[ExpectEvent {
            key: post_key,
            kind: ExpectEventKind::Post {
                text: text.into(),
                quote: None,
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

pub(crate) async fn set_ban_status(identity: &str, banned: bool) {
    let (mut moderator, guard) = TestClient::trusted_moderator().await;
    moderator.submit_events().await;
    drop(guard);
    let auth_token = moderator.create_auth_token();

    let mut request = tonic::Request::new(SetBanStatusRequest {
        target_identity: identity.to_owned(),
        banned,
    });
    request
        .metadata_mut()
        .insert("authorization", auth_token.try_into().unwrap());

    identity_service()
        .await
        .set_ban_status(request)
        .await
        .expect("failed to ban identity");

    if banned {
        let response = moderator
            .event_sync_client()
            .list_events(ListEventsRequest {
                size: Some(1),
                page_params: None,
                filters: Some(ListEventsFilters {
                    identity: identity.to_owned(),
                    ..Default::default()
                }),
            })
            .await
            .expect("list_events failed")
            .into_inner();
        assert!(
            response.event_bundles.is_empty()
                && response.event_hints.is_empty()
        );
    }
}

pub(crate) async fn prune_blob(mut blobs: Vec<Blob>) {
    for _ in 0..=5 {
        if remove_deleted_blobs(&mut blobs).await {
            // Another prune call already removed the blob(s).
            return;
        }

        let output =
            run_admin_cli(&["prune-blobs", "--grace-period-secs", "0"]).await;

        let stdout = String::from_utf8_lossy(&output.stdout);
        if stdout.contains("skip") {
            // If we skipped the pruning (e.g. when another process is holding
            // the lock) we need to try again to ensure the blob(s) the caller
            // cares about are pruned.
            sleep(Duration::from_millis(50)).await;
        }
    }

    panic!("running admin CLI to prune blobs failed to remove all blobs");
}

/// Remove blobs from `blobs` that are deleted from the content file store.
///
/// Returns true if all blobs in `blobs` are deleted, false otherwise.
async fn remove_deleted_blobs(blobs: &mut Vec<Blob>) -> bool {
    let mut blob_iter = blobs.iter().enumerate().skip(0);
    while let Some((idx, blob)) = blob_iter.next() {
        if get_blob(&blob).await.is_none() {
            drop(blob_iter);
            blobs.swap_remove(idx);
            blob_iter = blobs.iter().enumerate().skip(idx);
        }
    }
    blobs.is_empty()
}
