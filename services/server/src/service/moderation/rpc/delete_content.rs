//! `delete_content`: erases one event from this server and resolves the
//! reports on it.

use tonic::Status;

use crate::service::context::AuthContext;
use crate::service::identity::rpc::common::require_moderator;
use crate::service::identity::service::erase_event;
use crate::service::moderation::repository;
use crate::service::moderation::rpc::common::target_key;
use crate::service::proto::{
    DeleteContentRequest, DeleteContentResponse, ReportStatus,
};

pub async fn handle(
    mut ctx: AuthContext,
    req: DeleteContentRequest,
) -> Result<DeleteContentResponse, Status> {
    require_moderator(&mut ctx).await?;
    let moderator = &*ctx.auth;

    let key = target_key(req.target.as_ref())?;

    let erased = erase_event(&mut ctx.db, &key).await.map_err(|e| {
        tracing::error!(error = %e, "delete_content erase error");
        Status::internal("internal server error")
    })?;
    repository::Mutation::set_status_on_target(
        &mut ctx.db,
        &key,
        ReportStatus::Resolved,
        moderator,
    )
    .await
    .map_err(|e| {
        tracing::error!(error = %e, "delete_content resolve reports db error");
        Status::internal("internal server error")
    })?;

    tracing::info!(
        moderator = moderator,
        target = ?req.target,
        events = erased.events,
        content = erased.content,
        "content deleted"
    );
    Ok(DeleteContentResponse {})
}
