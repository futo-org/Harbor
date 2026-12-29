//! VerificationTarget events for a claim: who has been asked to verify.

use tonic::Status;

use crate::data::EventWithContentRow;
use crate::data::pipeline;
use crate::service::context::PublicContext;
use crate::service::events::TargetEventKey;
use crate::service::proto::{
    ListVerificationTargetsRequest, ListVerificationTargetsResponse,
};
use crate::service::verifications::repository::{
    Query as Repository, VerificationEventDto,
};

use super::common::event_list;

struct Params {
    claim_key: TargetEventKey,
}

pub async fn handle(
    mut ctx: PublicContext,
    req: ListVerificationTargetsRequest,
) -> Result<ListVerificationTargetsResponse, Status> {
    let params = Params {
        claim_key: TargetEventKey::from_request(
            req.claim_event_key,
            "claim_event_key",
        )?,
    };
    let view = pipeline::create_pipeline(
        &mut ctx,
        &params,
        fetch,
        event_list::hydrate,
        event_list::filter,
        event_list::view,
    )
    .await?;
    Ok(ListVerificationTargetsResponse {
        event_bundles: view.event_bundles,
        event_hints: view.event_hints,
    })
}

async fn fetch(
    ctx: &mut PublicContext,
    params: &Params,
) -> Result<Vec<EventWithContentRow>, Status> {
    Ok(Repository::list_target_events_for_claims(
        &mut ctx.db,
        std::slice::from_ref(&params.claim_key),
    )
    .await
    .map_err(|error| {
        tracing::error!(%error, "failed to list verification targets for claim");
        Status::internal("internal server error")
    })?
    .into_iter()
    .map(VerificationEventDto::into_row)
    .collect())
}

#[cfg(test)]
mod tests {
    use sea_orm::{DbBackend, MockDatabase};

    use crate::service::verifications::rpc::common::tests::{
        claim_event_key, ctx, no_rows, target_row,
    };

    use super::*;

    #[tokio::test]
    async fn returns_target_bundles_newest_first() {
        let db = MockDatabase::new(DbBackend::Postgres)
            .append_query_results([vec![
                target_row(2, "alice", &["bob"]),
                target_row(1, "alice", &["carol"]),
            ]])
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
            ListVerificationTargetsRequest {
                claim_event_key: Some(claim_event_key("alice")),
            },
        )
        .await
        .unwrap();

        assert_eq!(response.event_bundles.len(), 2);
        assert_eq!(
            response.event_bundles[0]
                .signed_event
                .as_ref()
                .unwrap()
                .event_bytes,
            vec![2]
        );
    }

    #[tokio::test]
    async fn rejects_a_missing_claim_key() {
        let db = MockDatabase::new(DbBackend::Postgres).into_connection();
        let ctx = ctx(db)
            .await
            .public_rw(&tonic::Request::new(()))
            .await
            .unwrap();

        let result = handle(
            ctx,
            ListVerificationTargetsRequest {
                claim_event_key: None,
            },
        )
        .await;
        assert_eq!(result.unwrap_err().code(), tonic::Code::InvalidArgument);
    }

    #[tokio::test]
    async fn rejects_a_claim_key_without_a_signer() {
        let db = MockDatabase::new(DbBackend::Postgres).into_connection();
        let ctx = ctx(db)
            .await
            .public_rw(&tonic::Request::new(()))
            .await
            .unwrap();

        let mut key = claim_event_key("alice");
        key.signed_by = None;
        let result = handle(
            ctx,
            ListVerificationTargetsRequest {
                claim_event_key: Some(key),
            },
        )
        .await;
        assert_eq!(result.unwrap_err().code(), tonic::Code::InvalidArgument);
    }
}
