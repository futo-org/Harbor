//! `suggest_follow`: profile (update events) the identity could follow.
//! An anonymous caller gets the default suggestions only.

use tonic::Status;

use crate::data::filter::{self, Filtered};
use crate::data::hydration::{self, HydrateConfig, HydrationState};
use crate::data::pipeline::{self, Fetched};
use crate::data::{Marker, PaginationParams, assemble_bundle};
use crate::service::context::{Auth, PublicContext};
use crate::service::graph::repository::{
    FollowSuggestionEvent, FollowSuggestionsSortedBy, Query,
};
use crate::service::proofs::service::attach_proofs;
use crate::service::proto::{
    FollowSuggestion, SuggestFollowRequest, SuggestFollowResponse,
};

struct Params {
    pagination: PaginationParams<FollowSuggestionsSortedBy>,
}

pub async fn handle(
    mut ctx: PublicContext,
    req: SuggestFollowRequest,
) -> Result<SuggestFollowResponse, Status> {
    let pagination =
        PaginationParams::from_req_params(req.page_params.as_ref())?;
    let params = Params { pagination };

    pipeline::create_pipeline(
        &mut ctx,
        &params,
        fetch,
        hydrate,
        filter::deleted_or_blocked,
        view,
    )
    .await
}

async fn fetch(
    ctx: &mut PublicContext,
    params: &Params,
) -> Result<Fetched<FollowSuggestionEvent, FollowSuggestionsSortedBy>, Status> {
    let mut rows = Query::suggest_follow(
        &mut ctx.db,
        ctx.auth.identity(),
        &params.pagination.cursor_filter,
        params.pagination.limit + 1, // For pagination.
    )
    .await
    .map_err(|err| {
        tracing::error!(error = %err, "failed to suggest identities to follow");
        Status::internal("internal server error")
    })?;

    let page_info = pipeline::finalize_fetch(
        &mut rows,
        &params.pagination.cursor_filter,
        params.pagination.limit,
        |row| Marker {
            sorted_by: row.followers.len().cast_signed() as i32,
            event_id: row.event.id,
        },
    );
    Ok(Fetched { rows, page_info })
}

async fn hydrate(
    ctx: &mut PublicContext,
    _: &Params,
    fetched: &Fetched<FollowSuggestionEvent, FollowSuggestionsSortedBy>,
) -> Result<HydrationState, Status> {
    let mut hydration =
        hydration::hydrate(ctx, &fetched.rows, &HydrateConfig::default())
            .await?;

    let follows = fetched
        .rows
        .iter()
        .flat_map(|row| {
            row.followers
                .iter()
                .map(|follower| (&*row.event.identity, &**follower))
        })
        .collect::<Vec<_>>();
    let follow_events = Query::follow_events(&mut ctx.db, follows)
        .await
        .map_err(|err| {
            tracing::error!(error = %err, "failed to get follow events");
            Status::internal("internal server error")
        })?;
    hydration.follow_events.extend(follow_events);

    Ok(hydration)
}

async fn view(
    ctx: &mut PublicContext,
    _: &Params,
    filtered: Filtered<FollowSuggestionEvent, FollowSuggestionsSortedBy>,
    hydration: HydrationState,
) -> Result<SuggestFollowResponse, Status> {
    let mut suggestions = filtered
        .rows
        .into_iter()
        .map(|row| FollowSuggestion {
            suggestion: Some(assemble_bundle(
                (row.event, Some(row.content)),
                &hydration.stats,
            )),
            followers: row.followers,
        })
        .collect::<Vec<_>>();
    attach_proofs(
        ctx,
        suggestions
            .iter_mut()
            .filter_map(|suggestion| suggestion.suggestion.as_mut()),
    )
    .await?;

    Ok(SuggestFollowResponse {
        suggestions,
        page_info: Some(filtered.page_info.to_proto()?),
        event_hints: hydration.into_hints(),
    })
}
