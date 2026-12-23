//! Job that prunes all data for a deleted identity.

use std::ops::ControlFlow;
use std::sync::Arc;
use std::time::{Duration, Instant};

use sea_orm::DatabaseConnection;
use tokio::sync::Semaphore;

use crate::ContentFilestore;
use crate::config;
use crate::cron::Cron;
use crate::db::DbConn;
use crate::service::identity::repository;
use crate::service::identity::service::{PerformedBy, erase_identity};

/// Default duration between two checks if any identities need pruning.
const DEFAULT_TIME_BETWEEN_CHECKS: Duration = Duration::from_hours(6);

/// Maximum number of concurrent identity pruning tasks.
const MAX_CONCURRENCY: usize = 10;

pub(crate) fn start(
    cron: &Cron,
    db: DatabaseConnection,
    filestore: ContentFilestore,
) {
    let c = cron.clone();
    cron.repeated(move || {
        let cron = c.clone();
        let db = db.clone();
        let filestore = filestore.clone();
        async move {
            run(
                &cron,
                db,
                filestore,
                config::get().identity_prune_grace,
                MAX_CONCURRENCY,
                config::get().identity_prune_dry_run,
            )
            .await;
            ControlFlow::Continue(DEFAULT_TIME_BETWEEN_CHECKS)
        }
    });
}

async fn run(
    cron: &Cron,
    mut db: DatabaseConnection,
    filestore: ContentFilestore,
    grace_period: Duration,
    max_concurrency: usize,
    dry_run: bool,
) {
    let identities =
        repository::Query::identities_to_be_pruned(&mut db, grace_period)
            .await
            .unwrap();

    let concurrency = Arc::new(Semaphore::new(max_concurrency));
    for identity in identities {
        let prune = prune_identity(
            concurrency.clone(),
            db.clone(),
            filestore.clone(),
            identity,
            dry_run,
        );
        cron.spawn(async move {
            // Errors are already logged.
            let _ = prune.await;
        });
    }
}

pub(crate) async fn prune_identity(
    concurrency: Arc<Semaphore>,
    db: DatabaseConnection,
    filestore: ContentFilestore,
    identity: String,
    dry_run: bool,
) -> Result<(), String> {
    let start = Instant::now();
    // Get a permit before we start to limit the amount of database connections
    // used.
    let _permit = concurrency.acquire().await.unwrap();
    tracing::debug!(%identity, permit_acquire_duration = ?start.elapsed(), "pruning identity");

    let mut db = match DbConn::from_pool(&db).await {
        Ok(db) => db,
        Err(error) => {
            tracing::warn!(%error, %identity, "failed acquire database connection for pruning identity");
            return Err(format!(
                "failed to acquire database connection to prune identity '{identity}': {error}"
            ));
        }
    };

    let result = erase_identity(
        &mut db,
        &filestore,
        &identity,
        PerformedBy::System,
        dry_run,
        false, /* Force lock. */
    )
    .await;
    if let Err(error) = result {
        tracing::warn!(%error, %identity, "failed to prune identity");
        return Err(format!("failed to erase identity '{identity}': {error}"));
    }
    Ok(())
}
