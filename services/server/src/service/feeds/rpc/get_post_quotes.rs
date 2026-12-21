//! `get_post_quotes`: gets the quotes for a given post.

use tonic::Status;

use crate::data::hydration::{self, HydrateConfig, HydrationState};
use crate::data::pipeline::create_pipeline;
use crate::service::context::PublicContext;
use crate::service::events::TargetEventKey;
use crate::service::feeds::repository::Query;
use crate::service::feeds::rpc::common::{
    self as feeds_pipeline, Fetched, GetFeedResponseFilter, GetFeedResponseView,
};
use crate::service::proto::{GetFeedResponse, GetPostQuotesRequest};

struct Params {
    event_key: TargetEventKey,
    common: feeds_pipeline::Params,
}

pub async fn handle(
    mut ctx: PublicContext,
    req: GetPostQuotesRequest,
) -> Result<GetFeedResponse, Status> {
    let event_key = TargetEventKey::from_request(req.event_key, "event_key")?;
    let common = feeds_pipeline::Params::from_req_params(
        &req.page_params,
        req.omit_labels,
    )?;
    let params = Params { event_key, common };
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
) -> Result<Fetched, Status> {
    let rows = Query::quotes(
        &mut ctx.db,
        &params.event_key,
        &params.common.cursor_filter,
        params.common.limit + 1,
    )
    .await
    .map_err(|error| {
        tracing::error!(%error, "error listing quotes for post");
        Status::internal("internal server error")
    })?;
    Ok(feeds_pipeline::finalize_fetch(rows, &params.common))
}

async fn hydrate(
    ctx: &mut PublicContext,
    _: &Params,
    fetched: &Fetched,
) -> Result<HydrationState, Status> {
    hydration::hydrate(ctx, &fetched.rows, &HydrateConfig::default()).await
}

async fn filter(
    _: &mut PublicContext,
    params: &Params,
    fetched: Fetched,
    hydration: &HydrationState,
) -> Result<GetFeedResponseFilter, Status> {
    feeds_pipeline::filter(fetched, hydration, &params.common.omit_labels).await
}

async fn view(
    ctx: &mut PublicContext,
    _: &Params,
    filtered: GetFeedResponseFilter,
    hydration: HydrationState,
) -> Result<GetFeedResponseView, Status> {
    feeds_pipeline::view(ctx, filtered, hydration).await
}
