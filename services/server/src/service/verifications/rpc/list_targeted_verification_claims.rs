//! Claims whose owner asked `target_identity` for verification — the
//! identity's inbox of verification requests.

use std::collections::HashSet;

use tonic::Status;

use crate::data::hydration::HydrationState;
use crate::data::pipeline;
use crate::service::context::PublicContext;
use crate::service::events::TargetEventKey;
use crate::service::events::tombstone::tombstoned_keys;
use crate::service::proto::{
    ListTargetedVerificationClaimsRequest,
    ListTargetedVerificationClaimsResponse,
};
use crate::service::verifications::repository::Query as Repository;

use super::common::claim_bundles::{self, FetchedClaims};

struct Params {
    target_identity: String,
    omit_labels: Vec<String>,
}

pub async fn handle(
    mut ctx: PublicContext,
    req: ListTargetedVerificationClaimsRequest,
) -> Result<ListTargetedVerificationClaimsResponse, Status> {
    // TODO: use AuthContext here.
    if req.target_identity.is_empty() {
        return Err(Status::invalid_argument("target_identity is required"));
    }

    let params = Params {
        target_identity: req.target_identity,
        omit_labels: req.omit_labels,
    };
    let view = pipeline::create_pipeline(
        &mut ctx,
        &params,
        fetch,
        claim_bundles::hydrate,
        filter,
        claim_bundles::view,
    )
    .await?;
    Ok(ListTargetedVerificationClaimsResponse {
        claim_bundles: view.claim_bundles,
        event_hints: view.event_hints,
    })
}

/// Fetches claims that are targeted at an identity and returns relevant
/// VerificationClaim, VerificationTarget and VerificationVerify events
async fn fetch(
    ctx: &mut PublicContext,
    params: &Params,
) -> Result<FetchedClaims, Status> {
    let targets = Repository::list_targets_for_identity(
        &mut ctx.db,
        &params.target_identity,
    )
    .await
    .map_err(|error| {
        tracing::error!(%error, "failed to list verification targets for identity");
        Status::internal("internal server error")
    })?;

    let target_keys: Vec<TargetEventKey> =
        targets.iter().map(|t| t.target_key.clone()).collect();
    let revoked = tombstoned_keys(ctx, &target_keys).await?;

    let mut seen: HashSet<TargetEventKey> = HashSet::new();
    let claim_keys: Vec<TargetEventKey> = targets
        .into_iter()
        .filter(|t| !revoked.contains(&t.target_key))
        .map(|t| t.claim_key)
        .filter(|key| seen.insert(key.clone()))
        .collect();

    let claims = Repository::list_claim_events_by_keys(
        &mut ctx.db,
        &claim_keys,
    )
    .await
    .map_err(|error| {
        tracing::error!(%error, "failed to list targeted verification claims");
        Status::internal("internal server error")
    })?;

    claim_bundles::fetch_verification_state(ctx, claims).await
}

/// Drop tombstoned events and claims carrying an omitted label.
async fn filter(
    ctx: &mut PublicContext,
    params: &Params,
    fetched: FetchedClaims,
    hydration: &HydrationState,
) -> Result<FetchedClaims, Status> {
    let live = claim_bundles::filter(ctx, params, fetched, hydration).await?;
    Ok(claim_bundles::drop_omitted(
        live,
        hydration,
        &params.omit_labels,
    ))
}

#[cfg(test)]
mod tests {
    use sea_orm::{DbBackend, MockDatabase};

    use crate::service::verifications::rpc::common::tests::{
        claim_row, ctx, no_rows, target_row, target_table_row,
    };

    use super::*;

    #[tokio::test]
    async fn returns_claims_targeting_the_identity() {
        let db = MockDatabase::new(DbBackend::Postgres)
            // Requests naming "bob", their tombstones, the claims they
            // reference, the claims' targets and verifies, one combined
            // tombstone lookup, then the identity and profile hint queries.
            .append_query_results([vec![target_table_row(2, "alice", "bob")]])
            .append_query_results([no_rows()])
            .append_query_results([vec![claim_row(1, "alice")]])
            .append_query_results([vec![target_row(2, "alice", &["bob"])]])
            .append_query_results([no_rows()])
            .append_query_results([no_rows()])
            .append_query_results([no_rows()])
            .append_query_results([no_rows()])
            .append_query_results([no_rows()])
            .into_connection();
        let ctx = ctx(db)
            .await
            .public_rw(&tonic::Request::new(()))
            .await
            .unwrap();

        let response = handle(
            ctx,
            ListTargetedVerificationClaimsRequest {
                target_identity: "bob".to_string(),
                omit_labels: Vec::new(),
            },
        )
        .await
        .unwrap();

        assert_eq!(response.claim_bundles.len(), 1);
        let bundle = &response.claim_bundles[0];
        assert_eq!(
            bundle
                .claim
                .as_ref()
                .unwrap()
                .signed_event
                .as_ref()
                .unwrap()
                .event_bytes,
            vec![1]
        );
        assert_eq!(bundle.targets.len(), 1);
        assert!(bundle.verifies.is_empty());
    }

    #[tokio::test]
    async fn dedupes_repeated_requests_for_the_same_claim() {
        let db = MockDatabase::new(DbBackend::Postgres)
            .append_query_results([vec![
                target_table_row(3, "alice", "bob"),
                target_table_row(2, "alice", "bob"),
            ]])
            .append_query_results([no_rows()])
            .append_query_results([vec![claim_row(1, "alice")]])
            .append_query_results([vec![
                target_row(3, "alice", &["bob"]),
                target_row(2, "alice", &["bob"]),
            ]])
            .append_query_results([no_rows()])
            .append_query_results([no_rows()])
            .append_query_results([no_rows()])
            .append_query_results([no_rows()])
            .append_query_results([no_rows()])
            .into_connection();
        let ctx = ctx(db)
            .await
            .public_rw(&tonic::Request::new(()))
            .await
            .unwrap();

        let response = handle(
            ctx,
            ListTargetedVerificationClaimsRequest {
                target_identity: "bob".to_string(),
                omit_labels: Vec::new(),
            },
        )
        .await
        .unwrap();

        assert_eq!(response.claim_bundles.len(), 1);
        assert_eq!(response.claim_bundles[0].targets.len(), 2);
    }

    #[tokio::test]
    async fn returns_nothing_when_no_requests_exist() {
        // Only the requests query runs: no target keys means no tombstone
        // lookup, and no claim keys means no further queries.
        let db = MockDatabase::new(DbBackend::Postgres)
            .append_query_results([Vec::<(
                entity::event::Model,
                entity::content_verification_target::Model,
            )>::new()])
            .into_connection();
        let ctx = ctx(db)
            .await
            .public_rw(&tonic::Request::new(()))
            .await
            .unwrap();

        let response = handle(
            ctx,
            ListTargetedVerificationClaimsRequest {
                target_identity: "bob".to_string(),
                omit_labels: Vec::new(),
            },
        )
        .await
        .unwrap();

        assert!(response.claim_bundles.is_empty());
    }

    #[tokio::test]
    async fn rejects_an_empty_identity() {
        let db = MockDatabase::new(DbBackend::Postgres).into_connection();
        let ctx = ctx(db)
            .await
            .public_rw(&tonic::Request::new(()))
            .await
            .unwrap();

        let result = handle(
            ctx,
            ListTargetedVerificationClaimsRequest {
                target_identity: String::new(),
                omit_labels: Vec::new(),
            },
        )
        .await;
        assert_eq!(result.unwrap_err().code(), tonic::Code::InvalidArgument);
    }
}
