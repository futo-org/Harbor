//! `list_events`: raw filtered listing of events. Returns every row
//! the query produced, **including tombstoned ones** — callers
//! (sync clients, debug tools) need the unfiltered stream.

use polycentric_common::models::protos_v2::EventBundle;
use sea_orm::DbErr;
use tonic::Status;

use crate::data::hydration::{HydrationState, collect_identities};
use crate::data::{
    CursorFilter, EventSequence, EventWithContentRow, Marker, PageInfo,
    PaginationParams, assemble_bundles, assemble_hint, bundle_into_hint,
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
    EventKey, ListEventsRequest, ListEventsResponse, PublicKey,
};
use crate::service::stats::service::gather_stats_for;

type Fetched = pipeline::Fetched<EventWithContentRow, EventSequence>;

pub struct Filtered {
    pub live_rows: Vec<EventWithContentRow>,
    pub page_info: PageInfo<EventSequence>,
}

pub struct Params {
    pub cursor_filter: CursorFilter<EventSequence>,
    pub limit: u32,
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
    // Prefer page_params over size as it's soft deprecated.
    let (cursor_filter, limit) = match (req.page_params.as_ref(), req.size) {
        (Some(params), _) => {
            let PaginationParams {
                cursor_filter,
                limit,
            } = PaginationParams::from_req_params(Some(params))?;
            (cursor_filter, limit)
        }
        (None, Some(limit)) => {
            (CursorFilter::default(), limit.clamp(1, 200) as u32)
        }
        (None, None) => (CursorFilter::default(), 200), // Old default limit.
    };

    let filters = req.filters.unwrap_or_default();
    let params = Params {
        cursor_filter,
        limit,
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

    pipeline::create_pipeline(&mut ctx, &params, fetch, hydrate, filter, view)
        .await
}

async fn fetch(
    ctx: &mut PublicContext,
    params: &Params,
) -> Result<Fetched, Status> {
    let mut rows = EventsRepository::list_events(
        &mut ctx.db,
        params.cursor_filter,
        params.limit + 1, // +1 to determine if there is another page.
        params.collection,
        params.identity.clone(),
        params.signed_by.clone(),
        params.sequence_gt,
        params.sequence_lt,
        params.heads.clone(),
    )
    .await
    .map_err(map_db_err)?;

    let page_info = pipeline::finalize_fetch(
        &mut rows,
        &params.cursor_filter,
        params.limit,
        |(event, _)| Marker {
            sorted_by: event.sequence,
            event_id: event.id,
        },
    );

    Ok(Fetched { rows, page_info })
}

async fn hydrate(
    ctx: &mut PublicContext,
    _params: &Params,
    fetched: &Fetched,
) -> Result<HydrationState, Status> {
    let rows = &fetched.rows;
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
        .map_err(map_db_err)?;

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
    fetched: Fetched,
    _hydration: &HydrationState,
) -> Result<Filtered, Status> {
    let Fetched { rows, page_info } = fetched;
    Ok(Filtered {
        live_rows: rows,
        page_info,
    })
}

async fn view(
    ctx: &mut PublicContext,
    _: &Params,
    filtered: Filtered,
    hydration: HydrationState,
) -> Result<ListEventsResponse, Status> {
    let Filtered {
        live_rows,
        page_info,
    } = filtered;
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

    Ok(ListEventsResponse {
        event_bundles,
        event_hints,
        page_info: Some(page_info.to_proto()?),
    })
}

fn map_db_err(e: DbErr) -> Status {
    tracing::error!(error = %e, "list_events db error");
    Status::internal("internal server error")
}
