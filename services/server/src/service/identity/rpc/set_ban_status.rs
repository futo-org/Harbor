//! `set_ban_status`: bans or unbans an identity on this server after
//! verifying the caller is a moderator. The ban is attributed to the
//! authenticated moderator identity. A ban erases the identity's events
//! here and resolves the reports on them.

use tonic::Status;

use crate::service::content::content_filestore::ContentFilestore;
use crate::service::context::{AuthenticatedIdentity, RequestContext};
use crate::service::identity::repository;
use crate::service::identity::rpc::common::require_moderator;
use crate::service::identity::service::{PerformedBy, erase_identity};
use crate::service::moderation::repository as moderation_repo;
use crate::service::proto::{SetBanStatusRequest, SetBanStatusResponse};

pub async fn handle(
    mut ctx: RequestContext<AuthenticatedIdentity>,
    req: SetBanStatusRequest,
) -> Result<SetBanStatusResponse, Status> {
    require_moderator(&mut ctx).await?;
    let moderator = ctx.auth;

    repository::Mutation::set_banned(
        &mut ctx.db,
        &req.target_identity,
        req.banned,
        &moderator.identity,
    )
    .await
    .map_err(|e| {
        tracing::error!(error = %e, "set_ban_status db error");
        Status::internal("internal server error")
    })?;

    tracing::info!(
        moderator = &*moderator.identity,
        target = req.target_identity,
        banned = req.banned,
        "ban status changed"
    );

    if req.banned {
        erase_identity(
            &mut ctx.db,
            filestore,
            &req.target_identity,
            PerformedBy::Identity {
                identity: moderator.identity.clone(),
                public_key: moderator.public_key.to_string(),
            },
            false, /* Dry run. */
            true,  /* Force locking. */
        )
        .await
        .map_err(|e| {
            tracing::error!(error = %e, "set_ban_status erase error");
            Status::internal("internal server error")
        })?;
        moderation_repo::Mutation::resolve_reports_by_author(
            &mut ctx.db,
            &req.target_identity,
            &moderator.identity,
        )
        .await
        .map_err(|e| {
            tracing::error!(error = %e, "set_ban_status resolve reports db error");
            Status::internal("internal server error")
        })?;
    }

    Ok(SetBanStatusResponse {})
}
