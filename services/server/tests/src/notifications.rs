//! Needs the `workers` process running.

use std::time::{Duration, Instant};

use crate::banning::set_ban_status;
use crate::deleting::prune_identities;
use crate::*;

const NOTIFICATION_TIMEOUT: Duration = Duration::from_secs(5);

#[tokio::test]
async fn mentions_notify_identities_and_skip_the_reply_target() {
    let mut parent_author = TestClient::new().await;
    parent_author.post_text("parent", current_timestamp());
    let parent_key = parent_author.get_last_event_key();
    parent_author.submit_events().await;

    let mut curly_mentioned = TestClient::new().await;
    curly_mentioned.submit_events().await;
    let mut bare_mentioned = TestClient::new().await;
    bare_mentioned.submit_events().await;

    let mut author = TestClient::new().await;
    author.reply(
        parent_key,
        &format!(
            "hi @{} @{{{},someone@example.com}} @{{{}}}",
            bare_mentioned.identity(),
            curly_mentioned.identity(),
            parent_author.identity(),
        ),
        current_timestamp() + 1,
    );
    author.submit_events().await;

    let author_identity = author.identity().to_owned();
    assert_eq!(
        wait_for_notifications(bare_mentioned.identity(), 1).await,
        vec![(NotificationKind::Mention, author_identity.clone())],
        "bare identity mention gets one Mention"
    );
    assert_eq!(
        wait_for_notifications(curly_mentioned.identity(), 1).await,
        vec![(NotificationKind::Mention, author_identity.clone())],
        "curly identity mention gets one Mention"
    );
    assert_eq!(
        wait_for_notifications(parent_author.identity(), 1).await,
        vec![(NotificationKind::Reply, author_identity)],
        "reply parent that is also mentioned gets one Reply, no Mention"
    );
}

#[tokio::test]
async fn reply_notification_includes_current_post_counts() {
    let mut parent_author = TestClient::new().await;
    parent_author.post_text("parent", current_timestamp());
    let parent_key = parent_author.get_last_event_key();
    parent_author.submit_events().await;

    let mut author = TestClient::new().await;
    author.reply(parent_key, "reply", current_timestamp());
    let reply_key = author.get_last_event_key();
    author.submit_events().await;

    let mut client = notification_service().await;
    assert_eq!(
        wait_for_notifications(parent_author.identity(), 1).await,
        vec![(NotificationKind::Reply, author.identity().to_owned())]
    );

    parent_author.thumbs_up(reply_key, current_timestamp());
    parent_author.submit_events().await;

    let notification = client
        .list_notifications(ListNotificationsRequest {
            identity: parent_author.identity().to_owned(),
            ..Default::default()
        })
        .await
        .expect("list_notifications failed")
        .into_inner()
        .notifications
        .pop()
        .expect("missing reply notification");
    let reply = notification
        .trigger_event
        .and_then(|bundle| bundle.meta)
        .expect("missing reply counts");
    assert_eq!(reply.reaction_count, Some(1));
    assert_eq!(reply.upvote_count, Some(1));
    assert_eq!(
        reply.emoji_reactions,
        [ReactionTally {
            emoji: "👍".to_owned(),
            positive: true,
            count: 1,
        }]
    );
    let parent = notification
        .target_event
        .and_then(|bundle| bundle.meta)
        .expect("missing parent counts");
    assert_eq!(parent.reply_count, Some(1));
}

/// `(kind, author identity)` of each notification addressed to `identity`,
/// polled until at least `expected_count` arrive or the timeout passes.
async fn wait_for_notifications(
    identity: &str,
    expected_count: usize,
) -> Vec<(NotificationKind, String)> {
    let mut client = notification_service().await;
    let deadline = Instant::now() + NOTIFICATION_TIMEOUT;
    loop {
        let notifications = client
            .list_notifications(ListNotificationsRequest {
                identity: identity.to_owned(),
                first: None,
                after: None,
                omit_labels: vec![],
            })
            .await
            .expect("list_notifications failed")
            .into_inner()
            .notifications;
        if notifications.len() >= expected_count || Instant::now() > deadline {
            return notifications
                .iter()
                .map(|n| {
                    let signed = n
                        .trigger_event
                        .as_ref()
                        .and_then(|b| b.signed_event.as_ref())
                        .expect("trigger event missing");
                    let event = Event::decode(&*signed.event_bytes).unwrap();
                    (n.kind.try_into().unwrap(), event.key.unwrap().identity)
                })
                .collect();
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
}

/// The unread count stream starts at the current count, rises when the
/// workers insert a notification, and drops to zero on acknowledge from
/// another connection. Needs the `workers` process running.
#[tokio::test]
async fn unread_count_stream_follows_new_notifications_and_acknowledge() {
    let mut recipient = TestClient::new().await;
    recipient.submit_events().await;
    let auth_token = recipient.create_auth_token();

    let mut stream = unread_notification_counts(auth_token.clone()).await;
    assert_eq!(
        next_count(&mut stream).await,
        0,
        "a new identity has nothing unread"
    );

    let mut follower = TestClient::new().await;
    follower
        .follow_identity(recipient.identity().to_owned(), current_timestamp());
    let follow_key = follower.get_last_event_key();
    follower.submit_events().await;

    assert_eq!(
        next_count(&mut stream).await,
        1,
        "the follow is pushed to the open stream"
    );

    let mut request = tonic::Request::new(AcknowledgeNotificationsRequest {
        last_seen: Some(follow_key),
    });
    request
        .metadata_mut()
        .insert("authorization", auth_token.try_into().unwrap());
    notification_service()
        .await
        .acknowledge_notifications(request)
        .await
        .expect("acknowledge failed");

    assert_eq!(
        next_count(&mut stream).await,
        0,
        "acknowledging clears the count"
    );
}

#[tokio::test]
async fn unread_count_stream_rejects_unauthenticated() {
    let mut client = notification_service().await;
    let result = client
        .subscribe_unread_notification_count(
            SubscribeUnreadNotificationCountRequest {},
        )
        .await;
    match result {
        Err(status) => assert_eq!(status.code(), tonic::Code::Unauthenticated),
        Ok(_) => panic!("unauthenticated subscribe must fail"),
    }
}

#[tokio::test]
async fn follow_notifications_are_deleted() {
    let follow_key = std::cell::Cell::new(None);
    test_notification_deletion(
        async |sender, receiver| {
            sender.follow_identity(
                receiver.identity().to_owned(),
                current_timestamp(),
            );
            follow_key.set(Some(sender.get_last_event_key()));
        },
        |sender, _receiver, notifications| {
            assert!(notifications.len() == 1);
            let (notification_kind, ref from) = notifications[0];
            assert_eq!(notification_kind, NotificationKind::Follow);
            assert_eq!(from, sender.identity());
        },
        async |sender, _receiver| {
            sender.delete_key(follow_key.take().unwrap(), current_timestamp());
        },
    )
    .await
}

#[tokio::test]
async fn post_with_mention_notifications_are_deleted() {
    let post_key = std::cell::Cell::new(None);
    test_notification_deletion(
        async |sender, receiver| {
            sender.post_text(
                &format!("Hello @{{{}}}", receiver.identity(),),
                current_timestamp(),
            );
            post_key.set(Some(sender.get_last_event_key()));
        },
        |sender, _receiver, notifications| {
            assert!(notifications.len() == 1);
            let (notification_kind, ref from) = notifications[0];
            assert_eq!(notification_kind, NotificationKind::Mention);
            assert_eq!(from, sender.identity());
        },
        async |sender, _receiver| {
            sender.delete_key(post_key.take().unwrap(), current_timestamp());
        },
    )
    .await
}

#[tokio::test]
async fn reply_notifications_are_deleted() {
    let reply_key = std::cell::Cell::new(None);
    test_notification_deletion(
        async |sender, receiver| {
            receiver.post_text("Hello, World!", current_timestamp());
            let post_key = receiver.get_last_event_key();
            sender.reply(post_key, "Reply", current_timestamp());
            reply_key.set(Some(sender.get_last_event_key()));
        },
        |sender, _receiver, notifications| {
            assert!(notifications.len() == 1);
            let (notification_kind, ref from) = notifications[0];
            assert_eq!(notification_kind, NotificationKind::Reply);
            assert_eq!(from, sender.identity());
        },
        async |sender, _receiver| {
            sender.delete_key(reply_key.take().unwrap(), current_timestamp());
        },
    )
    .await
}

#[tokio::test]
async fn quote_notifications_are_deleted() {
    let quote_key = std::cell::Cell::new(None);
    test_notification_deletion(
        async |sender, receiver| {
            receiver.post_text("Hello, World!", current_timestamp());
            let post_key = receiver.get_last_event_key();
            sender.quote(post_key, "Quote", current_timestamp());
            quote_key.set(Some(sender.get_last_event_key()));
        },
        |sender, _receiver, notifications| {
            assert!(notifications.len() == 1);
            let (notification_kind, ref from) = notifications[0];
            assert_eq!(notification_kind, NotificationKind::Quote);
            assert_eq!(from, sender.identity());
        },
        async |sender, _receiver| {
            sender.delete_key(quote_key.take().unwrap(), current_timestamp());
        },
    )
    .await
}

#[tokio::test]
async fn repost_notifications_are_deleted() {
    let repost_key = std::cell::Cell::new(None);
    test_notification_deletion(
        async |sender, receiver| {
            receiver.post_text("Hello, World!", current_timestamp());
            let post_key = receiver.get_last_event_key();
            sender.repost_key(post_key, current_timestamp());
            repost_key.set(Some(sender.get_last_event_key()));
        },
        |sender, _receiver, notifications| {
            assert!(notifications.len() == 1);
            let (notification_kind, ref from) = notifications[0];
            assert_eq!(notification_kind, NotificationKind::Repost);
            assert_eq!(from, sender.identity());
        },
        async |sender, _receiver| {
            sender.delete_key(repost_key.take().unwrap(), current_timestamp());
        },
    )
    .await
}

#[tokio::test]
async fn reaction_notifications_are_deleted() {
    let reaction_key = std::cell::Cell::new(None);
    test_notification_deletion(
        async |sender, receiver| {
            receiver.post_text("Hello, World!", current_timestamp());
            let post_key = receiver.get_last_event_key();
            sender.thumbs_up(post_key, current_timestamp());
            reaction_key.set(Some(sender.get_last_event_key()));
        },
        |sender, _receiver, notifications| {
            assert!(notifications.len() == 1);
            let (notification_kind, ref from) = notifications[0];
            assert_eq!(notification_kind, NotificationKind::Reaction);
            assert_eq!(from, sender.identity());
        },
        async |sender, _receiver| {
            sender
                .delete_key(reaction_key.take().unwrap(), current_timestamp());
        },
    )
    .await
}

#[tokio::test]
async fn verification_target_notifications_are_deleted() {
    let verification_target_key = std::cell::Cell::new(None);
    test_notification_deletion(
        async |sender, receiver| {
            sender.github_verification_claim("Bob", current_timestamp());
            let verification_key = sender.get_last_event_key();
            sender.verification_target(
                VerificationTarget {
                    claim_event_key: Some(verification_key),
                    target_identities: vec![receiver.identity().to_owned()],
                },
                current_timestamp(),
            );
            verification_target_key.set(Some(sender.get_last_event_key()));
        },
        |sender, _receiver, notifications| {
            assert!(notifications.len() == 1);
            let (notification_kind, ref from) = notifications[0];
            assert_eq!(
                notification_kind,
                NotificationKind::VerificationRequest
            );
            assert_eq!(from, sender.identity());
        },
        async |sender, _receiver| {
            sender.delete_key(
                verification_target_key.take().unwrap(),
                current_timestamp(),
            );
        },
    )
    .await
}

#[tokio::test]
async fn verification_verify_notifications_are_deleted() {
    let verification_target_key = std::cell::Cell::new(None);
    test_notification_deletion(
        async |sender, receiver| {
            receiver.github_verification_claim("Bob", current_timestamp());
            let verification_key = receiver.get_last_event_key();
            receiver.verification_target(
                VerificationTarget {
                    claim_event_key: Some(verification_key.clone()),
                    target_identities: vec![sender.identity().to_owned()],
                },
                current_timestamp(),
            );
            sender
                .verification_verify_key(verification_key, current_timestamp());
            verification_target_key.set(Some(sender.get_last_event_key()));
        },
        |sender, _receiver, notifications| {
            assert!(notifications.len() == 1);
            let (notification_kind, ref from) = notifications[0];
            assert_eq!(
                notification_kind,
                NotificationKind::VerificationComplete
            );
            assert_eq!(from, sender.identity());
        },
        async |sender, _receiver| {
            sender.delete_key(
                verification_target_key.take().unwrap(),
                current_timestamp(),
            );
        },
    )
    .await
}

/// Tests the following scenarios that should delete notifications:
/// 1. event that triggered the event is deleted.
/// 2. identity that triggered the event is banned.
/// 3. identity that triggered the event deleted themselves.
async fn test_notification_deletion(
    trigger_notifications: impl AsyncFn(&mut TestClient, &mut TestClient) + Clone,
    assert_notifications: impl Fn(
        &TestClient,
        &TestClient,
        Vec<(NotificationKind, String)>,
    ) + Clone,
    delete_notifications: impl AsyncFn(&mut TestClient, &mut TestClient),
) {
    println!("Scenario 1. event that triggered the event is deleted");
    test_notification_deletion_event_deleted(
        trigger_notifications.clone(),
        assert_notifications.clone(),
        delete_notifications,
    )
    .await;

    println!("Scenario 2. identity that triggered the event is banned");
    test_notification_deletion_identity_banned(
        trigger_notifications.clone(),
        assert_notifications.clone(),
    )
    .await;

    println!(
        "Scenario 3. identity that triggered the event deleted themselves"
    );
    test_notification_deletion_identity_self_deleted(
        trigger_notifications,
        assert_notifications,
    )
    .await;
}

/// See [`test_notification_deletion`], tests scenario 1.
async fn test_notification_deletion_event_deleted(
    trigger_notifications: impl AsyncFn(&mut TestClient, &mut TestClient),
    assert_notifications: impl Fn(
        &TestClient,
        &TestClient,
        Vec<(NotificationKind, String)>,
    ),
    delete_notifications: impl AsyncFn(&mut TestClient, &mut TestClient),
) {
    let (mut sender, mut receiver, mut notification_unread_counts) =
        setup_notification_deletion_test(
            trigger_notifications,
            assert_notifications,
        )
        .await;

    // Delete all notifications.
    delete_notifications(&mut sender, &mut receiver).await;
    sender.submit_events().await;
    receiver.submit_events().await;

    assert_zero_notifications(&mut receiver, &mut notification_unread_counts)
        .await;
}

/// See [`test_notification_deletion`], tests scenario 2.
async fn test_notification_deletion_identity_banned(
    trigger_notifications: impl AsyncFn(&mut TestClient, &mut TestClient),
    assert_notifications: impl Fn(
        &TestClient,
        &TestClient,
        Vec<(NotificationKind, String)>,
    ),
) {
    let (sender, mut receiver, mut notification_unread_counts) =
        setup_notification_deletion_test(
            trigger_notifications,
            assert_notifications,
        )
        .await;

    work_around_eventual_consistency().await;
    set_ban_status(sender.identity(), true).await;

    assert_zero_notifications(&mut receiver, &mut notification_unread_counts)
        .await;
}

/// See [`test_notification_deletion`], tests scenario 3.
async fn test_notification_deletion_identity_self_deleted(
    trigger_notifications: impl AsyncFn(&mut TestClient, &mut TestClient),
    assert_notifications: impl Fn(
        &TestClient,
        &TestClient,
        Vec<(NotificationKind, String)>,
    ),
) {
    let (sender, mut receiver, mut notification_unread_counts) =
        setup_notification_deletion_test(
            trigger_notifications,
            assert_notifications,
        )
        .await;

    work_around_eventual_consistency().await;
    sender.delete_self().await;
    prune_identities().await;

    assert_zero_notifications(&mut receiver, &mut notification_unread_counts)
        .await;
}

async fn setup_notification_deletion_test(
    trigger_notifications: impl AsyncFn(&mut TestClient, &mut TestClient),
    assert_notifications: impl Fn(
        &TestClient,
        &TestClient,
        Vec<(NotificationKind, String)>,
    ),
) -> (
    TestClient,
    TestClient,
    tonic::Streaming<SubscribeUnreadNotificationCountResponse>,
) {
    let mut sender = TestClient::new().await;
    sender.submit_events().await;
    let mut receiver = TestClient::new().await;
    receiver.submit_events().await;

    // Should start with a unread count of zero.
    let mut notification_unread_counts =
        unread_notification_counts(receiver.create_auth_token()).await;
    assert!(next_count(&mut notification_unread_counts).await == 0);

    // Trigger the notification(s).
    trigger_notifications(&mut sender, &mut receiver).await;
    sender.submit_events().await;
    receiver.submit_events().await;

    // Should have at least one notification now.
    let notifications_count = next_count(&mut notification_unread_counts).await;
    assert!(notifications_count >= 1);
    let notifications = wait_for_notifications(receiver.identity(), 1).await;
    println!("Got notifications after triggering: {notifications:?}");
    assert_eq!(notifications.len(), notifications_count as usize);
    assert_notifications(&sender, &receiver, notifications);

    (sender, receiver, notification_unread_counts)
}

async fn assert_zero_notifications(
    receiver: &mut TestClient,
    notification_unread_counts: &mut tonic::Streaming<
        SubscribeUnreadNotificationCountResponse,
    >,
) {
    assert!(next_count(notification_unread_counts).await == 0);
    let notifications = wait_for_notifications(receiver.identity(), 0).await;
    assert!(
        notifications.is_empty(),
        "got unexpected notifications: {notifications:?}"
    );
}

async fn unread_notification_counts(
    auth_token: String,
) -> tonic::Streaming<SubscribeUnreadNotificationCountResponse> {
    let mut notifications = notification_service().await;
    let mut request =
        tonic::Request::new(SubscribeUnreadNotificationCountRequest {});
    request
        .metadata_mut()
        .insert("authorization", auth_token.try_into().unwrap());
    let response = notifications
        .subscribe_unread_notification_count(request)
        .await
        .expect("failed to subscribe to unread notification cound");
    assert_eq!(
        response.metadata().get("cache-control").unwrap(),
        "no-transform",
        "proxies must not compress the stream"
    );
    response.into_inner()
}

/// Next count from the stream, or a panic after `NOTIFICATION_TIMEOUT`.
async fn next_count(
    stream: &mut tonic::Streaming<SubscribeUnreadNotificationCountResponse>,
) -> u32 {
    tokio::time::timeout(NOTIFICATION_TIMEOUT, stream.message())
        .await
        .unwrap_or_else(|_| panic!("no count update within the timeout"))
        .expect("stream failed")
        .expect("stream ended")
        .count
}

async fn work_around_eventual_consistency() {
    tokio::time::sleep(Duration::from_millis(200)).await;
}
