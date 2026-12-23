//! Operator commands.

use std::cmp::min;
use std::process::ExitCode;
use std::sync::Arc;
use std::time::Duration;

use tokio::sync::Semaphore;
use tokio::task::JoinSet;

use crate::USAGE_EXIT_CODE;
use crate::config;
use crate::cron::{blob_index, blob_prune, identity_prune};
use crate::db::DbConn;
use crate::db::client::build_db_clients;
use crate::service::content::content_filestore::{
    ContentFilestore, ContentFilestoreConfig,
};
use crate::service::identity::repository::Query;
use crate::service::identity::service as identity_service;

pub const USAGE: &str = "usage: server delete-events (--identity <hex> | --public-key <hex>) [--yes]
       server prune-content [--yes]
       server sync-blob-index [--yes]
       server prune-blobs [--yes] [--grace-period-secs <secs>]
       server prune-identities [--yes] [--grace-period-secs <secs>]";

const SUCCESS_EXIT_CODE: u8 = 0;
const FAILURE_EXIT_CODE: u8 = 1;
const DRY_RUN_EXIT_CODE: u8 = 10;
const BAD_CONFIG: u8 = 12;

pub async fn delete_events(args: Vec<String>) -> ExitCode {
    let mut identity = None;
    let mut public_key = None;
    let mut yes = false;
    let mut args = args.into_iter();
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--identity" => identity = args.next(),
            "--public-key" => public_key = args.next(),
            "--yes" => yes = true,
            _ => return usage_error(&format!("unexpected argument: {arg}")),
        }
    }
    let mut db = connect().await;
    let (identities, count, public_key) = match (identity, public_key) {
        (Some(identity), None) => {
            let count = Query::count_events(&mut db, &identity)
                .await
                .expect("failed to count events");
            (vec![identity], count, None)
        }
        (None, Some(key)) => {
            let Ok(key) = hex::decode(key) else {
                return usage_error("--public-key must be hex");
            };
            let counts = Query::identities_signed_by(&mut db, &key)
                .await
                .expect("failed to find identities");
            let count = counts.iter().map(|(_, n)| *n as u64).sum();
            let identities = counts.into_iter().map(|(i, _)| i).collect();
            (identities, count, Some(key))
        }
        _ => {
            return usage_error(
                "pass exactly one of --identity or --public-key",
            );
        }
    };
    if !yes {
        println!(
            "{count} events across {} identities would be deleted; add --yes to delete them",
            identities.len()
        );
        return ExitCode::from(DRY_RUN_EXIT_CODE);
    }

    let filestore = match filestore().await {
        Ok(filestore) => filestore,
        Err(exit_code) => return exit_code,
    };
    let total = match public_key {
        Some(key) => identity_service::erase_signed_by(
            &mut db,
            &filestore,
            &key,
            &identities,
        )
        .await
        .expect("failed to delete events"),
        None => identity_service::erase_identity(
            &mut db,
            &filestore,
            &identities[0],
            identity_service::PerformedBy::AdminCli,
            !yes, /* Dry run. */
            true, /* Force lock. */
        )
        .await
        .expect("failed to delete events")
        .unwrap(),
    };
    println!(
        "deleted {} events, {} orphaned content rows and {} blobs across {} identities",
        total.events,
        total.content,
        total.blobs,
        identities.len()
    );
    ExitCode::from(SUCCESS_EXIT_CODE)
}

pub async fn prune_content(args: Vec<String>) -> ExitCode {
    let yes = match args.as_slice() {
        [] => false,
        [flag] if flag == "--yes" => true,
        _ => return usage_error("unexpected arguments"),
    };

    let mut db = connect().await;
    if !yes {
        let count = Query::count_orphan_content(&mut db)
            .await
            .expect("failed to count orphaned content");
        println!(
            "{count} content rows would be deleted; add --yes to delete them"
        );
        return ExitCode::from(DRY_RUN_EXIT_CODE);
    }

    let filestore = match filestore().await {
        Ok(filestore) => filestore,
        Err(exit_code) => return exit_code,
    };
    let pruned = identity_service::prune_content(&mut db, &filestore)
        .await
        .expect("failed to prune content");
    println!(
        "deleted {} orphaned content rows and {} blobs",
        pruned.content, pruned.blobs
    );
    ExitCode::from(SUCCESS_EXIT_CODE)
}

pub async fn sync_blob_index(args: Vec<String>) -> ExitCode {
    let yes = match args.as_slice() {
        [] => false,
        [flag] if flag == "--yes" => true,
        _ => return usage_error("unexpected arguments"),
    };

    let mut db = connect().await;
    let filestore = match filestore().await {
        Ok(filestore) => filestore,
        Err(exit_code) => return exit_code,
    };
    let result = if yes {
        blob_index::sync(&mut db, &filestore).await
    } else {
        // Dry run, roll back the changes.
        let mut tx = db.begin().await.expect("failed to start transaction");
        let result = blob_index::sync(&mut tx, &filestore).await;
        tx.rollback()
            .await
            .expect("failed to roll back transaction");
        result
    };
    if let Err(err) = result {
        eprintln!("failed to sync blob index: {err}");
        return ExitCode::from(FAILURE_EXIT_CODE);
    }
    if !yes {
        println!("dry run, no blobs were added; add --yes to add them");
        return ExitCode::from(DRY_RUN_EXIT_CODE);
    }
    ExitCode::from(SUCCESS_EXIT_CODE)
}

pub async fn blob_prune(args: Vec<String>) -> ExitCode {
    let mut grace_period = config::get().blob_prune_grace;
    let mut yes = false;
    let mut args = args.into_iter();
    while let Some(arg) = args.next() {
        match &*arg {
            "--yes" => yes = true,
            "--grace-period-secs" => {
                if let Some(arg) = args.next() {
                    match arg.parse() {
                        Ok(value) => grace_period = Duration::from_secs(value),
                        Err(err) => {
                            return usage_error(&format!(
                                "failed to parse argument to --grace-period-secs: {err}"
                            ));
                        }
                    }
                } else {
                    return usage_error(
                        "missing argument to --grace-period-secs",
                    );
                }
            }
            arg => return usage_error(&format!("unexpected argument: {arg}")),
        }
    }

    let mut db = connect().await;
    let filestore = match filestore().await {
        Ok(filestore) => filestore,
        Err(exit_code) => return exit_code,
    };
    if let Err(()) =
        blob_prune::run(&mut db, &filestore, grace_period, !yes).await
    {
        eprintln!("failed to prune blobs (see error logs above)");
        return ExitCode::from(FAILURE_EXIT_CODE);
    }
    if !yes {
        println!("dry run, no blobs were pruned; add --yes to prune them");
        return ExitCode::from(DRY_RUN_EXIT_CODE);
    }
    ExitCode::from(SUCCESS_EXIT_CODE)
}

pub async fn identities_prune(args: Vec<String>) -> ExitCode {
    let mut grace_period = config::get().identity_prune_grace;
    let mut yes = false;
    let mut args = args.into_iter();
    while let Some(arg) = args.next() {
        match &*arg {
            "--yes" => yes = true,
            "--grace-period-secs" => {
                if let Some(arg) = args.next() {
                    match arg.parse() {
                        Ok(value) => grace_period = Duration::from_secs(value),
                        Err(err) => {
                            return usage_error(&format!(
                                "failed to parse argument to --grace-period-secs: {err}"
                            ));
                        }
                    }
                } else {
                    return usage_error(
                        "missing argument to --grace-period-secs",
                    );
                }
            }
            arg => return usage_error(&format!("unexpected argument: {arg}")),
        }
    }

    let mut pool = db_pool().await;
    let filestore = match filestore().await {
        Ok(filestore) => filestore,
        Err(exit_code) => return exit_code,
    };
    let identities = Query::identities_to_be_pruned(&mut pool, grace_period)
        .await
        .expect("failed to find identities to prune");
    let total = identities.len();

    let concurrency = Arc::new(Semaphore::new(min(
        config::get().database_max_connections as usize,
        50,
    )));
    let mut tasks = JoinSet::new();
    for identity in identities {
        tasks.spawn(identity_prune::prune_identity(
            concurrency.clone(),
            pool.clone(),
            filestore.clone(),
            identity,
            !yes, /* Dry run. */
        ));
    }
    let mut failed = 0;
    while let Some(result) = tasks.join_next().await {
        let error = match result {
            Ok(Ok(())) => continue,
            Ok(Err(error)) => error,
            Err(error) => format!("failed to prune identity: {error}"),
        };
        eprintln!("{error}");
        failed += 1;
    }
    if failed > 0 {
        eprintln!("failed to prune {failed} of {total} identities");
        return ExitCode::from(FAILURE_EXIT_CODE);
    }
    if !yes {
        println!("dry run, no identities were pruned; add --yes to prune them");
        return ExitCode::from(DRY_RUN_EXIT_CODE);
    }
    ExitCode::from(SUCCESS_EXIT_CODE)
}

async fn db_pool() -> sea_orm::DatabaseConnection {
    build_db_clients(true, None, None)
        .await
        .expect("failed to connect to database")
        .0
}

/// No statement timeout: finding a key's identities scans every event.
async fn connect() -> DbConn {
    let pool = db_pool().await;
    DbConn::from_pool(&pool)
        .await
        .expect("failed to connect to database")
}

async fn filestore() -> Result<ContentFilestore, ExitCode> {
    match ContentFilestoreConfig::from_env() {
        Ok(cfg) => Ok(ContentFilestore::new(cfg).await),
        Err(error) => {
            eprintln!("object store not (correctly) configured: {error}");
            Err(ExitCode::from(BAD_CONFIG))
        }
    }
}

fn usage_error(message: &str) -> ExitCode {
    eprintln!("{message}\n{USAGE}");
    ExitCode::from(USAGE_EXIT_CODE)
}
