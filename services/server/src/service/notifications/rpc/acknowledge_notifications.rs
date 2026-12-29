use tonic::Status;

use crate::service::context::AuthContext;
use crate::service::events::TargetEventKey;
use crate::service::notifications::changes;
use crate::service::notifications::repository::{Mutation, Query};
use crate::service::proto::{
    AcknowledgeNotificationsRequest, AcknowledgeNotificationsResponse,
};

pub async fn handle(
    mut ctx: AuthContext,
    request: AcknowledgeNotificationsRequest,
) -> Result<AcknowledgeNotificationsResponse, Status> {
    let identity = &*ctx.auth;
    let last_seen =
        TargetEventKey::from_request(request.last_seen, "last_seen")?;

    let up_to = match Query::id_of_trigger(&mut ctx.db, identity, &last_seen)
        .await
        .map_err(|error| {
            tracing::error!(%error, "failed to find notification that needs to be acknowledged");
            Status::internal("internal server error")
        })? {
        Some(id) => id,
        // Not produced here, so this server has nothing newer to show.
        None => Query::newest_id(&mut ctx.db, identity)
            .await
            .map_err(|error| {
                tracing::error!(%error, "failed to find newest notification");
                Status::internal("internal server error")
            })?
            .unwrap_or(0),
    };

    Mutation::mark_read(&mut ctx.db, identity, up_to)
        .await
        .map_err(|error| {
            tracing::error!(%error, "failed to mark notifications as read");
            Status::internal("internal server error")
        })?;

    changes::notify(identity).await;

    Ok(AcknowledgeNotificationsResponse {})
}
