//! Cron system.

use std::future::Future;
use std::ops::ControlFlow;
use std::time::Duration;

use sea_orm::DatabaseConnection;
use tokio::task::JoinHandle;
use tokio::time::{MissedTickBehavior, interval, sleep};
use tokio_util::sync::CancellationToken;
use tokio_util::task::TaskTracker;

use crate::service::content::content_filestore::ContentFilestore;

pub(crate) mod blob_index;
pub(crate) mod blob_prune;
mod gravity;
pub(crate) mod identity_prune;

/// Start all cron jobs.
pub(crate) fn start_jobs(
    db: DatabaseConnection,
    filestore: ContentFilestore,
) -> Cron {
    let cron = Cron::new();
    gravity::update(&cron, db.clone());
    blob_prune::start(&cron, db.clone(), filestore.clone());
    identity_prune::start(&cron, db, filestore);
    cron
}

/// Cron jobs.
#[derive(Clone)]
pub(crate) struct Cron {
    tasks: TaskTracker,
    cancel: CancellationToken,
}

impl Cron {
    pub(crate) fn new() -> Cron {
        Cron {
            tasks: TaskTracker::new(),
            cancel: CancellationToken::new(),
        }
    }

    /// Cancel all jobs and wait for all jobs to stop.
    pub(crate) async fn cancel_and_wait(self) {
        self.cancel.cancel();
        self.close_and_wait().await;
    }

    /// Close the cron job for new jobs and wait for all existing jobs to stop.
    pub(crate) async fn close_and_wait(self) {
        self.tasks.close();
        self.tasks.wait().await;
    }

    /// Run `f` every `period` until it's canceled.
    fn every<F, Fut>(&self, period: Duration, mut f: F)
    where
        F: FnMut() -> Fut + Send + 'static,
        Fut: Future<Output = ControlFlow<()>> + Send + 'static,
    {
        let mut interval = interval(period);
        interval.set_missed_tick_behavior(MissedTickBehavior::Skip);
        self.spawn(async move {
            loop {
                interval.tick().await;
                if let ControlFlow::Break(()) = f().await {
                    break;
                }
            }
        });
    }

    /// Run `f` then sleep for the returned duration and call `f` again.
    fn repeated<F, Fut>(&self, mut f: F)
    where
        F: FnMut() -> Fut + Send + 'static,
        Fut: Future<Output = ControlFlow<(), Duration>> + Send + 'static,
    {
        self.spawn(async move {
            loop {
                let duration = match f().await {
                    ControlFlow::Continue(duration) => duration,
                    ControlFlow::Break(()) => break,
                };
                sleep(duration).await;
            }
        });
    }

    /// Spawn a future.
    ///
    /// Uses the task tracer and supports cancelation. The returned handle
    /// resolves to `None` if the future was cancelled.
    fn spawn<Fut>(&self, fut: Fut) -> JoinHandle<Option<Fut::Output>>
    where
        Fut: Future<Output: Send + 'static> + Send + 'static,
    {
        let cancel = self.cancel.clone();
        self.tasks.spawn(cancel.run_until_cancelled_owned(fut))
    }
}
