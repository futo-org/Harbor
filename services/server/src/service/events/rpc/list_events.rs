//! `list_events`: raw filtered listing of events. Returns every row
//! the query produced, **including tombstoned ones** — callers
//! (sync clients, debug tools) need the unfiltered stream.

use polycentric_common::models::protos_v2::EventBundle;
use tonic::Status;

use crate::data::hydration::{HydrationState, collect_identities};
use crate::data::{
    EventWithContentRow, assemble_bundles, assemble_hint, bundle_into_hint,
    pipeline,
};
use crate::service::context::PublicContext;
use crate::service::events::repository::Query as EventsRepository;
use crate::service::events::{TargetEventKey, tombstone};
use crate::service::identity::service::{
    list_identity_events, list_profile_events,
};
use crate::service::proofs::service::attach_proofs;
use crate::service::proto::{
    EventHint, EventKey, ListEventsRequest, ListEventsResponse, PublicKey,
};
use crate::service::stats::service::gather_stats_for;

#[derive(Default)]
pub struct Filtered {
    pub live_rows: Vec<EventWithContentRow>,
}

#[derive(Default)]
pub struct View {
    pub event_bundles: Vec<EventBundle>,
    pub event_hints: Vec<EventHint>,
}

pub struct Params {
    pub size: u64,
    pub collection: Option<i32>,
    pub identity: String,
    pub signed_by: Option<PublicKey>,
    pub sequence_gt: Option<i64>,
    pub sequence_lt: Option<i64>,
    pub heads: Vec<EventKey>,
}

pub async fn handle(
    mut ctx: PublicContext,
    req: ListEventsRequest,
) -> Result<ListEventsResponse, Status> {
    let size = req.size.unwrap_or(200).min(200) as u64;
    let filters = req.filters.unwrap_or_default();
    let params = Params {
        size,
        collection: filters.collection,
        identity: filters.identity,
        signed_by: filters.signed_by,
        sequence_gt: filters.sequence_gt,
        sequence_lt: filters.sequence_lt,
        heads: filters.heads,
    };

    if params.identity.is_empty() {
        return Err(Status::invalid_argument("Identity is required"));
    }

    let result = pipeline::create_pipeline(
        &mut ctx, &params, fetch, hydrate, filter, view,
    )
    .await?;

    Ok(ListEventsResponse {
        event_bundles: result.event_bundles,
        event_hints: result.event_hints,
    })
}

async fn fetch(
    ctx: &mut PublicContext,
    params: &Params,
) -> Result<Vec<EventWithContentRow>, Status> {
    EventsRepository::list_events(
        &mut ctx.db,
        Some(params.size),
        params.collection,
        params.identity.clone(),
        params.signed_by.clone(),
        params.sequence_gt,
        params.sequence_lt,
        params.heads.clone(),
    )
    .await
    .map_err(|error| {
        tracing::error!(%error, "failed to list events");
        Status::internal("internal server error")
    })
}

#[allow(clippy::ptr_arg)] // signature must match pipeline's HRTB (&Fetched = &Vec<…>)
async fn hydrate(
    ctx: &mut PublicContext,
    _params: &Params,
    rows: &Vec<EventWithContentRow>,
) -> Result<HydrationState, Status> {
    let identities = collect_identities(rows.iter());

    let keys = rows
        .iter()
        .map(|(event, _)| TargetEventKey::of(event))
        .collect::<Vec<_>>();

    let identity_events = list_identity_events(ctx, identities.clone()).await?;

    let profile_events = list_profile_events(ctx, identities).await?;

    // We won't filter out tombstoned events, but we still collect deletions
    // so that we can send them as hints.
    let deletes_by_target = tombstone::validated_tombstones(ctx, &keys).await?;

    let stats = gather_stats_for(&mut ctx.db, rows.iter().map(|(e, _)| e.id))
        .await
        .map_err(|error| {
            tracing::error!(%error, "failed to gather event stats");
            Status::internal("internal server error")
        })?;

    Ok(HydrationState {
        identity_events,
        profile_events,
        stats,
        deletes_by_target,
        ..Default::default()
    })
}

async fn filter(
    _: &mut PublicContext,
    _: &Params,
    rows: Vec<EventWithContentRow>,
    _hydration: &HydrationState,
) -> Result<Filtered, Status> {
    Ok(Filtered { live_rows: rows })
}

async fn view(
    ctx: &mut PublicContext,
    _: &Params,
    filtered: Filtered,
    hydration: HydrationState,
) -> Result<View, Status> {
    let Filtered { live_rows, .. } = filtered;
    let HydrationState {
        identity_events,
        profile_events,
        stats,
        deletes_by_target,
        ..
    } = hydration;

    let mut event_bundles = assemble_bundles(live_rows, &stats);
    let mut tombstone_bundles: Vec<EventBundle> =
        deletes_by_target.into_values().flatten().collect();

    attach_proofs(ctx, event_bundles.iter_mut().chain(&mut tombstone_bundles))
        .await?;

    let mut event_hints = identity_events
        .into_iter()
        .chain(profile_events)
        .map(|row| assemble_hint(row, &stats))
        .collect::<Vec<_>>();
    event_hints.extend(tombstone_bundles.into_iter().map(bundle_into_hint));

    Ok(View {
        event_bundles,
        event_hints,
    })
}
