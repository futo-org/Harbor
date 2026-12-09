//! `resolve_report`: records a moderator's decision on an event's reports.

use tonic::Status;

use crate::service::context::AuthContext;
use crate::service::identity::rpc::common::require_moderator;
use crate::service::moderation::repository;
use crate::service::moderation::rpc::common::target_key;
use crate::service::proto::{
    ReportStatus, ResolveReportRequest, ResolveReportResponse,
};

pub async fn handle(
    mut ctx: AuthContext,
    req: ResolveReportRequest,
) -> Result<ResolveReportResponse, Status> {
    require_moderator(&mut ctx).await?;
    let moderator = &*ctx.auth;

    let status = match req.status() {
        ReportStatus::Unspecified => {
            return Err(Status::invalid_argument("status is required"));
        }
        status => status,
    };
    let key = target_key(req.target.as_ref())?;

    repository::Mutation::set_status_on_target(
        &mut ctx.db,
        &key,
        status,
        moderator,
    )
    .await
    .map_err(|e| {
        tracing::error!(error = %e, "resolve_report db error");
        Status::internal("internal server error")
    })?;

    tracing::info!(
        moderator = moderator,
        target = ?req.target,
        status = status as i16,
        "report status changed"
    );
    Ok(ResolveReportResponse {})
}
