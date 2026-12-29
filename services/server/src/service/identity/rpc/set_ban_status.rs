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
use crate::service::notifications::changes;
use crate::service::proto::{SetBanStatusRequest, SetBanStatusResponse};

pub async fn handle(
    mut ctx: RequestContext<AuthenticatedIdentity>,
    filestore: &ContentFilestore,
    req: SetBanStatusRequest,
) -> Result<SetBanStatusResponse, Status> {
    require_moderator(&mut ctx).await?;
    let moderator = ctx.auth;
    let identity = &*req.target_identity;
    let banned = req.banned;

    repository::Mutation::set_banned(
        &mut ctx.db,
        identity,
        banned,
        &moderator.identity,
    )
    .await
    .map_err(|error| {
        tracing::error!(%error, identity, "failed to set ban status of identity");
        Status::internal("internal server error")
    })?;

    tracing::info!(
        moderator = &*moderator.identity,
        identity,
        banned,
        "ban status changed"
    );

    if banned {
        let identities_to_notify = repository::Query::identities_notified_by_identity(&mut ctx.db, identity)
            .await
            .map_err(|error| {
                tracing::error!(%error, identity, "failed to query identities to notify");
                Status::internal("internal server error")
            })?;

        erase_identity(
            &mut ctx.db,
            filestore,
            identity,
            PerformedBy::Identity {
                identity: moderator.identity.clone(),
                public_key: moderator.public_key.to_string(),
            },
            false, /* Dry run. */
            true,  /* Force locking. */
        )
        .await
        .map_err(|error| {
            tracing::error!(%error, identity, "failed to erase identity");
            Status::internal("internal server error")
        })?;

        moderation_repo::Mutation::resolve_reports_by_author(
            &mut ctx.db,
            identity,
            &moderator.identity,
        )
        .await
        .map_err(|error| {
            tracing::error!(%error, identity, "failed to resolved reports by identity");
            Status::internal("internal server error")
        })?;

        changes::notify_many(identities_to_notify.iter().map(|i| &**i)).await;
    }

    Ok(SetBanStatusResponse {})
}
