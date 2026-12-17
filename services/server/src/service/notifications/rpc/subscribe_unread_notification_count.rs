use std::sync::Arc;

use tokio::sync::broadcast::error::RecvError;
use tokio::sync::{broadcast, mpsc};
use tokio_stream::wrappers::ReceiverStream;
use tonic::codegen::BoxStream;
use tonic::{Request, Status};

use crate::db::DbConn;
use crate::service::auth::authenticated_identity;
use crate::service::context::ServiceContext;
use crate::service::notifications::changes::Change;
use crate::service::notifications::repository::Query;
use crate::service::proto::{
    SubscribeUnreadNotificationCountRequest,
    SubscribeUnreadNotificationCountResponse,
};

/// Counting stops here; the client shows anything at the cap as "99+".
const MAX_COUNT: u64 = 100;

pub type CountStream = BoxStream<SubscribeUnreadNotificationCountResponse>;

/// Sends the current count, then a new one each time `changes` names the
/// identity (or everyone) and the count differs.
pub async fn handle(
    // NOTE: we don't want to use a Context here as we don't want to keep a
    // database connection alive while the stream is active.
    ctx: Arc<ServiceContext>,
    request: Request<SubscribeUnreadNotificationCountRequest>,
    mut changes: broadcast::Receiver<Change>,
) -> Result<CountStream, Status> {
    let identity = authenticated_identity(&request)
        .ok_or_else(|| Status::unauthenticated("authentication required"))?;

    let initial = count(&ctx, &identity).await?;
    let (tx, rx) = mpsc::channel(4);
    let _ = tx.try_send(Ok(response(initial)));

    tokio::spawn(async move {
        let mut last = initial;
        loop {
            let changed = tokio::select! {
                _ = tx.closed() => return,
                changed = changes.recv() => changed,
            };
            match changed {
                Ok(Change::Identity(changed)) if *changed != *identity => {
                    continue;
                }
                Ok(_) | Err(RecvError::Lagged(_)) => {}
                Err(RecvError::Closed) => return,
            }
            match count(&ctx, &identity).await {
                Ok(current) if current != last => {
                    last = current;
                    if tx.send(Ok(response(current))).await.is_err() {
                        return;
                    }
                }
                Ok(_) => {}
                Err(err) => {
                    tracing::warn!(error = %err.message(), "unread count refresh failed")
                }
            }
        }
    });

    Ok(Box::pin(ReceiverStream::new(rx)))
}

/// Reads the primary: a change arrives before any replica has the row.
async fn count(ctx: &ServiceContext, identity: &str) -> Result<u64, Status> {
    let mut db = DbConn::from_pool(&ctx.db).await?;
    Query::unread_count(&mut db, identity, MAX_COUNT)
        .await
        .map_err(|e| {
            tracing::error!(error = %e, "unread count db error");
            Status::internal("internal server error")
        })
}

fn response(count: u64) -> SubscribeUnreadNotificationCountResponse {
    SubscribeUnreadNotificationCountResponse {
        count: count as u32,
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::time::Duration;

    use entity::notification_read_marker;
    use polycentric_common::models::protos_v2::PublicKey;
    use sea_orm::{DatabaseBackend, DatabaseConnection, MockDatabase, Value};
    use tokio_stream::StreamExt;

    use super::*;
    use crate::service::auth::AuthenticatedIdentity;

    const BOB: &str = "bob";

    fn marker(last_read_id: i64) -> notification_read_marker::Model {
        notification_read_marker::Model {
            identity: BOB.to_string(),
            last_read_id,
            updated_at: chrono::DateTime::from_timestamp(0, 0).unwrap(),
        }
    }

    fn count_row(count: i64) -> BTreeMap<&'static str, Value> {
        BTreeMap::from([("num_items", Value::BigInt(Some(count)))])
    }

    fn mock_database_responses(
        responses: &[(Option<i64>, i64)],
    ) -> DatabaseConnection {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres);
        for &(last_read_id, count) in responses {
            db = db
                .append_query_results([last_read_id
                    .map(marker)
                    .into_iter()
                    .collect::<Vec<_>>()])
                .append_query_results([vec![count_row(count)]]);
        }
        db.into_connection()
    }

    fn request_as_bob() -> Request<SubscribeUnreadNotificationCountRequest> {
        let mut request =
            Request::new(SubscribeUnreadNotificationCountRequest {});
        request.extensions_mut().insert(AuthenticatedIdentity {
            identity: BOB.to_string(),
            public_key: PublicKey::default(),
        });
        request
    }

    async fn next_count(stream: &mut CountStream) -> Option<u32> {
        tokio::time::timeout(Duration::from_secs(1), stream.next())
            .await
            .ok()
            .flatten()
            .map(|r| r.expect("stream error").count)
    }

    #[tokio::test]
    async fn acknowledge_will_reference_primary_for_next_count() {
        // Primary will first report that there is no read marker, and 3 unread.
        // After the acknowledge, on the second query, it will report a read marker
        // of 3 with 0 unread.
        let primary = mock_database_responses(&[(None, 3), (Some(3), 0)]);
        // Replica will never update, and will always report 3 unread with no read
        // marker
        let replica = mock_database_responses(&[(None, 3), (None, 3)]);

        let kafka = common_kafka::build_producer()
            .await
            .expect("failed to build Kafka producer");
        let ctx = ServiceContext::new(primary, replica, kafka);
        let (changes_tx, changes_rx) = broadcast::channel(4);
        let mut stream = handle(ctx, request_as_bob(), changes_rx)
            .await
            .expect("subscribe failed");

        // Read first unread count as three
        assert_eq!(next_count(&mut stream).await, Some(3), "initial count");

        // Acknowledgement
        changes_tx.send(Change::Identity(BOB.into())).unwrap();

        // Read second unread count as zero
        assert_eq!(
            next_count(&mut stream).await,
            Some(0),
            "the count after acknowledge must reflect the primary's marker"
        );
    }
}
