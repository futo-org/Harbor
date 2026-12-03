//! gRPC `IdentityService` impl. Each method delegates to a handler
//! under `identity/rpc/`.
//!
//! These moderation endpoints are gated on the caller's authenticated
//! identity (populated by `auth_middleware` from the bearer JWT and read
//! from the request extensions): the ban endpoints require a moderator.

use std::sync::Arc;
use tonic::{Request, Response, Status};

use crate::service::content::content_filestore::ContentFilestore;
use crate::service::context::ServiceContext;
use crate::service::proto::identity_service_server::{
    IdentityService, IdentityServiceServer,
};
use crate::service::proto::{
    DeleteIdentityRequest, DeleteIdentityResponse, IsBannedRequest,
    IsBannedResponse, IsModeratorRequest, IsModeratorResponse, ListBansRequest,
    ListBansResponse, SetBanStatusRequest, SetBanStatusResponse,
};

pub mod common;
pub mod delete_identity;
pub mod is_banned;
pub mod is_moderator;
pub mod list_bans;
pub mod set_ban_status;

pub struct IdentityServiceImpl {
    ctx: Arc<ServiceContext>,
    filestore: ContentFilestore,
}

#[tonic::async_trait]
impl IdentityService for IdentityServiceImpl {
    async fn is_moderator(
        &self,
        request: Request<IsModeratorRequest>,
    ) -> Result<Response<IsModeratorResponse>, Status> {
        let ctx = self.ctx.authenticted_ro(&request).await?;
        Ok(Response::new(
            is_moderator::handle(ctx, request.into_inner()).await?,
        ))
    }

    async fn set_ban_status(
        &self,
        request: Request<SetBanStatusRequest>,
    ) -> Result<Response<SetBanStatusResponse>, Status> {
        let ctx = self.ctx.authenticted_rw2(&request).await?;
        Ok(Response::new(
            set_ban_status::handle(ctx, &self.filestore, request.into_inner())
                .await?,
        ))
    }

    async fn is_banned(
        &self,
        request: Request<IsBannedRequest>,
    ) -> Result<Response<IsBannedResponse>, Status> {
        let ctx = self.ctx.authenticted_ro(&request).await?;
        Ok(Response::new(
            is_banned::handle(ctx, request.into_inner()).await?,
        ))
    }

    async fn list_bans(
        &self,
        request: Request<ListBansRequest>,
    ) -> Result<Response<ListBansResponse>, Status> {
        let ctx = self.ctx.authenticted_ro(&request).await?;
        Ok(Response::new(
            list_bans::handle(ctx, request.into_inner()).await?,
        ))
    }

    async fn delete_identity(
        &self,
        request: Request<DeleteIdentityRequest>,
    ) -> Result<Response<DeleteIdentityResponse>, Status> {
        let ctx = self.ctx.authenticted_rw2(&request).await?;
        Ok(Response::new(
            delete_identity::handle(ctx, request.into_inner()).await?,
        ))
    }
}

/// Creates the identity gRPC service.
pub fn build_identity_service(
    ctx: Arc<ServiceContext>,
    filestore: ContentFilestore,
) -> IdentityServiceServer<IdentityServiceImpl> {
    IdentityServiceServer::new(IdentityServiceImpl { ctx, filestore })
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use entity::{ban, moderator};
    use polycentric_common::models::protos_v2::PublicKey;
    use sea_orm::{DbBackend, MockDatabase};
    use tonic::Code;

    use crate::service::content::content_filestore::ContentFilestoreConfig;
    use crate::service::context::RequestContext;
    use crate::service::verifications::rpc::common::tests::ctx;

    use super::*;

    const MODERATOR: &str = "moderator-identity";
    const OTHER: &str = "some-other-identity";

    fn moderator_row() -> moderator::Model {
        let now = Utc::now();
        moderator::Model {
            identity: MODERATOR.to_string(),
            created_at: now,
            updated_at: now,
        }
    }

    fn ban_row(identity: &str) -> ban::Model {
        let now = Utc::now();
        ban::Model {
            identity: identity.to_string(),
            banned_by: Some(MODERATOR.to_string()),
            created_at: now,
            updated_at: now,
        }
    }

    /// A context whose `is_moderator` lookup (the first query every
    /// moderation handler runs) reports whether the caller is a moderator.
    async fn ctx_moderator(is_moderator: bool) -> Arc<ServiceContext> {
        let rows = if is_moderator {
            vec![moderator_row()]
        } else {
            vec![]
        };
        let db = MockDatabase::new(DbBackend::Postgres)
            .append_query_results([rows])
            .into_connection();
        ctx(db).await
    }

    /* TODO: move to integration tests, no longer possible as unit test.
    #[tokio::test]
    async fn is_moderator_rejects_unauthenticated() {
        let ctx = ctx_empty().await;
        let err =
            is_moderator::handle(ctx, Request::new(IsModeratorRequest {}))
                .await
                .unwrap_err();
        assert_eq!(err.code(), Code::Unauthenticated);
    }
    */

    #[tokio::test]
    async fn is_moderator_false_for_non_moderator() {
        let ctx = ctx_moderator(false).await.test_auth(OTHER).await;
        let response = is_moderator::handle(ctx, IsModeratorRequest {})
            .await
            .unwrap();
        assert!(!response.is_moderator);
    }

    #[tokio::test]
    async fn is_moderator_true_for_moderator() {
        let ctx = ctx_moderator(true).await.test_auth(MODERATOR).await;
        let response = is_moderator::handle(ctx, IsModeratorRequest {})
            .await
            .unwrap();
        assert!(response.is_moderator);
    }

    /* TODO: move to integration tests, no longer possible as unit test.
    #[tokio::test]
    async fn is_banned_rejects_unauthenticated() {
        let ctx = ctx_empty().await;
        let request = Request::new(IsBannedRequest {
            target_identity: "target".to_string(),
        });
        let err = is_banned::handle(ctx, request).await.unwrap_err();
        assert_eq!(err.code(), Code::Unauthenticated);
    }
    */

    #[tokio::test]
    async fn is_banned_rejects_non_moderator() {
        let ctx = ctx_moderator(false).await.test_auth(OTHER).await;
        let request = IsBannedRequest {
            target_identity: "target".to_string(),
        };
        let err = is_banned::handle(ctx, request).await.unwrap_err();
        assert_eq!(err.code(), Code::PermissionDenied);
    }

    #[tokio::test]
    async fn is_banned_reports_status_for_moderator() {
        // is_moderator lookup (a moderator), then the ban lookup (banned).
        let db = MockDatabase::new(DbBackend::Postgres)
            .append_query_results([vec![moderator_row()]])
            .append_query_results([vec![ban_row("target")]])
            .into_connection();
        let ctx = ctx(db).await.test_auth(MODERATOR).await;
        let request = IsBannedRequest {
            target_identity: "target".to_string(),
        };
        let response = is_banned::handle(ctx, request).await.unwrap();
        assert!(response.is_banned);
    }

    #[tokio::test]
    async fn list_bans_rejects_non_moderator() {
        let ctx = ctx_moderator(false).await.test_auth(OTHER).await;
        let request = ListBansRequest::default();
        let err = list_bans::handle(ctx, request).await.unwrap_err();
        assert_eq!(err.code(), Code::PermissionDenied);
    }

    #[tokio::test]
    async fn list_bans_returns_page_for_moderator() {
        // is_moderator lookup, then the page of ban rows.
        let db = MockDatabase::new(DbBackend::Postgres)
            .append_query_results([vec![moderator_row()]])
            .append_query_results([vec![ban_row("aaa"), ban_row("bbb")]])
            .into_connection();
        let ctx = ctx(db).await.test_auth(MODERATOR).await;
        let response = list_bans::handle(ctx, ListBansRequest::default())
            .await
            .unwrap();
        assert_eq!(
            response.banned_identities,
            vec!["aaa".to_string(), "bbb".to_string()]
        );
    }

    /* TODO: move to integration tests, no longer possible as unit test.
    #[tokio::test]
    async fn set_ban_status_rejects_unauthenticated() {
        let ctx = ctx_empty().await;
        let request = Request::new(SetBanStatusRequest {
            target_identity: "target".to_string(),
            banned: true,
        });
        let err = set_ban_status::handle(ctx, request).await.unwrap_err();
        assert_eq!(err.code(), Code::Unauthenticated);
    }
    */

    #[tokio::test]
    async fn set_ban_status_rejects_non_moderator() {
        let ctx = ctx_moderator(false).await.test_auth(OTHER).await;
        let RequestContext {
            db,
            kafka_producer,
            auth,
        } = ctx;
        let ctx = RequestContext {
            db,
            kafka_producer,
            auth: auth.with_public_key(PublicKey::default()),
        };
        let cfg = ContentFilestoreConfig::from_env().unwrap();
        let filestore = ContentFilestore::new(cfg).await;
        let request = SetBanStatusRequest {
            target_identity: "target".to_string(),
            banned: true,
        };
        let err = set_ban_status::handle(ctx, &filestore, request)
            .await
            .unwrap_err();
        assert_eq!(err.code(), Code::PermissionDenied);
    }
}
