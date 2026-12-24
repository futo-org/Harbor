//! Tests for reactions.

use tonic::Code;

use crate::*;

#[tokio::test]
async fn attributed_to_reaction() {
    let url = format!("https://harbor.social/{}", random_string());

    let mut client = TestClient::new().await;
    client.thumbs_up_to(&url, current_timestamp());
    client.submit_events().await;

    let mut other_client = TestClient::new().await;
    other_client.thumbs_down_to(&url, current_timestamp());
    other_client.submit_events().await;

    get_attributed_to_reaction_counts(
        url,
        1,
        1,
        vec![
            ReactionTally {
                emoji: "👍".to_owned(),
                positive: true,
                count: 1,
            },
            ReactionTally {
                emoji: "👎".to_owned(),
                positive: false,
                count: 1,
            },
        ],
    )
    .await;
}

#[tokio::test]
async fn attributed_to_reaction_unknown_url() {
    let url = format!("https://harbor.social/{}", random_string());

    get_attributed_to_reaction_counts(url, 0, 0, Vec::new()).await;
}

#[tokio::test]
async fn attributed_to_reaction_does_not_consider_deleted_events() {
    let url = format!("https://harbor.social/{}", random_string());

    let mut client = TestClient::new().await;
    client.thumbs_up_to(&url, current_timestamp());
    let upvote_key = client.get_last_event_key();
    client.submit_events().await;

    let mut other_client = TestClient::new().await;
    other_client.thumbs_down_to(&url, current_timestamp());
    let downvote_key = other_client.get_last_event_key();
    other_client.submit_events().await;

    get_attributed_to_reaction_counts(
        url.clone(),
        1,
        1,
        vec![
            ReactionTally {
                emoji: "👍".to_owned(),
                positive: true,
                count: 1,
            },
            ReactionTally {
                emoji: "👎".to_owned(),
                positive: false,
                count: 1,
            },
        ],
    )
    .await;

    client.delete_key(upvote_key, current_timestamp());
    client.submit_events().await;

    get_attributed_to_reaction_counts(
        url.clone(),
        0,
        1,
        vec![ReactionTally {
            emoji: "👎".to_owned(),
            positive: false,
            count: 1,
        }],
    )
    .await;

    other_client.delete_key(downvote_key, current_timestamp());
    other_client.submit_events().await;

    get_attributed_to_reaction_counts(url.clone(), 0, 0, Vec::new()).await;
}

#[tokio::test]
async fn attributed_to_reaction_wrong_usage() {
    let mut client = connect_event_sync().await;

    // Empty url.
    let err = client
        .get_attributed_to_reaction_counts(
            GetAttributedToReactionCountsRequest {
                attributed_to: Some(AttributedTo {
                    to: Some(To::Link(Link {
                        title: String::new(),
                        description: None,
                        image: None,
                        url: String::new(),
                        thumbnails: None,
                    })),
                }),
            },
        )
        .await
        .unwrap_err();
    assert_eq!(err.code(), Code::InvalidArgument);
    assert_eq!(err.message(), "attributed_to link url is required");

    // No to (in attributed to).
    let err = client
        .get_attributed_to_reaction_counts(
            GetAttributedToReactionCountsRequest {
                attributed_to: Some(AttributedTo { to: None }),
            },
        )
        .await
        .unwrap_err();
    assert_eq!(err.code(), Code::InvalidArgument);
    assert_eq!(err.message(), "attributed_to link url is required");

    // No attributed to.
    let err = client
        .get_attributed_to_reaction_counts(
            GetAttributedToReactionCountsRequest {
                attributed_to: None,
            },
        )
        .await
        .unwrap_err();
    assert_eq!(err.code(), Code::InvalidArgument);
    assert_eq!(err.message(), "attributed_to link url is required");
}

async fn get_attributed_to_reaction_counts(
    url: String,
    upvote_count: i64,
    downvote_count: i64,
    emoji_reactions: Vec<ReactionTally>,
) {
    let response = connect_event_sync()
        .await
        .get_attributed_to_reaction_counts(
            GetAttributedToReactionCountsRequest {
                attributed_to: Some(AttributedTo {
                    to: Some(To::Link(Link {
                        title: String::new(),
                        description: None,
                        image: None,
                        url,
                        thumbnails: None,
                    })),
                }),
            },
        )
        .await
        .unwrap()
        .into_inner();

    assert_eq!(response.upvote_count, upvote_count);
    assert_eq!(response.downvote_count, downvote_count);
    assert_eq!(response.emoji_reactions, emoji_reactions);
}
