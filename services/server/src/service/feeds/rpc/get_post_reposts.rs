//! `get_post_reposts`: gets the reposts for a given post.

use tonic::Status;

use crate::data::Marker;
use crate::data::hydration::{self, HydrateConfig, HydrationState};
use crate::data::pipeline::{create_pipeline, finalize_fetch};
use crate::data::{CursorFilter, PaginationParams};
use crate::service::context::PublicContext;
use crate::service::events::TargetEventKey;
use crate::service::feeds::repository::Query;
use crate::service::feeds::rpc::common::{
    self as feeds_pipeline, Fetched, GetFeedResponseFilter, GetFeedResponseView,
};
use crate::service::proto::{GetFeedResponse, GetPostRepostsRequest};

pub(crate) type SortedBy = (); // We only use the event id.

struct Params {
    event_key: TargetEventKey,
    omit_labels: Vec<String>,
    cursor_filter: CursorFilter<SortedBy>,
    limit: u64,
}

pub async fn handle(
    mut ctx: PublicContext,
    req: GetPostRepostsRequest,
) -> Result<GetFeedResponse, Status> {
    let event_key = TargetEventKey::from_request(req.event_key, "event_key")?;
    let PaginationParams {
        cursor_filter,
        limit,
    } = PaginationParams::from_req_params(req.page_params.as_ref())?;
    let params = Params {
        event_key,
        omit_labels: Vec::new(), // Not supported by the request.
        cursor_filter,
        limit: limit.into(),
    };
    let response =
        create_pipeline(&mut ctx, &params, fetch, hydrate, filter, view)
            .await?;
    Ok(GetFeedResponse {
        event_bundles: response.event_bundles,
        event_hints: response.event_hints,
        page_info: Some(response.page_info.to_proto()?),
    })
}

async fn fetch(
    ctx: &mut PublicContext,
    params: &Params,
) -> Result<Fetched<SortedBy>, Status> {
    let mut rows = Query::reposts(
        &mut ctx.db,
        &params.event_key,
        &params.cursor_filter,
        params.limit + 1, // For pagination.
    )
    .await
    .map_err(|error| {
        tracing::error!(%error, "error listing reposts for post");
        Status::internal("internal server error")
    })?;
    let page_info = finalize_fetch(
        &mut rows,
        &params.cursor_filter,
        params.limit as u32,
        |row| Marker {
            sorted_by: (), // Use event id.
            event_id: row.0.id,
        },
    );
    Ok(Fetched { rows, page_info })
}

async fn hydrate(
    ctx: &mut PublicContext,
    _: &Params,
    fetched: &Fetched<SortedBy>,
) -> Result<HydrationState, Status> {
    hydration::hydrate(ctx, &fetched.rows, &HydrateConfig::default()).await
}

async fn filter(
    _: &mut PublicContext,
    params: &Params,
    fetched: Fetched<SortedBy>,
    hydration: &HydrationState,
) -> Result<GetFeedResponseFilter<SortedBy>, Status> {
    feeds_pipeline::filter(fetched, hydration, &params.omit_labels).await
}

async fn view(
    ctx: &mut PublicContext,
    _: &Params,
    filtered: GetFeedResponseFilter<SortedBy>,
    hydration: HydrationState,
) -> Result<GetFeedResponseView<SortedBy>, Status> {
    feeds_pipeline::view(ctx, filtered, hydration).await
}
