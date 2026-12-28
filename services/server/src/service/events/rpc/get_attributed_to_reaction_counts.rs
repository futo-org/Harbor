use crate::service::context::PublicContext;
use crate::service::proto::{
    GetAttributedToReactionCountsRequest,
    GetAttributedToReactionCountsResponse, attributed_to::To,
};
use crate::service::stats::repository::Query;
use tonic::Status;

/// Limits the amount of unique (emoji, positive) tuples.
const LIMIT: u64 = 50;

/// Return the maintained upvote/downvote counts for an out-of-network target
/// (e.g. a video URL). Counts are kept up to date by the stats worker in
/// `attributed_to_reaction_summaries`; this just reads them.
pub async fn handle(
    mut ctx: PublicContext,
    req: GetAttributedToReactionCountsRequest,
) -> Result<GetAttributedToReactionCountsResponse, Status> {
    let url = match req.attributed_to.and_then(|a| a.to) {
        Some(To::Link(link)) if !link.url.is_empty() => link.url,
        _ => {
            return Err(Status::invalid_argument(
                "attributed_to link url is required",
            ));
        }
    };

    let (upvote_count, downvote_count) =
        Query::get_attributed_reaction_summary(&mut ctx.db, &url)
            .await
            .map_err(|error| {
                tracing::error!(%error, "failed to get attributed to reaction summary");
                Status::internal("internal server error")
            })?;

    let emoji_reactions = if upvote_count != 0 || downvote_count != 0 {
        Query::get_attributed_reactions(&mut ctx.db, &url, LIMIT)
            .await
            .map_err(|error| {
                tracing::error!(%error, "failed to get attributed to reactions");
                Status::internal("internal server error")
            })?
    } else {
        Vec::new()
    };

    Ok(GetAttributedToReactionCountsResponse {
        upvote_count,
        downvote_count,
        emoji_reactions,
    })
}
