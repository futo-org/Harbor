use std::process::ExitCode;

use common_kafka::build_producer;
use sea_orm::DatabaseConnection;

use crate::db::client::build_db_clients;
use crate::grpc::server::build_grpc_router;
use crate::routes::build_routes;
use crate::service::content::content_filestore::{
    ContentFilestore, ContentFilestoreConfig,
};
use crate::service::context::ServiceContext;
use crate::service::server::rpc::ServerConfig;

mod admin;
mod config;
mod cron;
mod data;
mod db;
mod grpc;
mod routes;
mod service;
mod util;
mod workers;

const SUCCESS_EXIT_CODE: u8 = 0;
const FAILURE_EXIT_CODE: u8 = 1;
const DRY_RUN_EXIT_CODE: u8 = 10;
const USAGE_EXIT_CODE: u8 = 11;
const BAD_CONFIG: u8 = 12;

/// Connect to the database, retrying with backoff.
async fn connect_db_with_retry(
    durable_commits: bool,
) -> (DatabaseConnection, DatabaseConnection) {
    let mut delay = std::time::Duration::from_secs(1);
    loop {
        match build_db_clients(
            durable_commits,
            Some(std::time::Duration::from_secs(3)), // Statement.
            Some(std::time::Duration::from_secs(5)), // Transaction.
        )
        .await
        {
            Ok((db, ro_db)) => return (db, ro_db),
            Err(e) => {
                tracing::warn!(
                    error = %e,
                    ?delay,
                    "failed to connect to database, retrying"
                );
                tokio::time::sleep(delay).await;
                delay = (delay * 2).min(std::time::Duration::from_secs(30));
            }
        }
    }
}

/// Build the server config served by `ServerService.GetInfo`. Version
/// comes from the crate's `Cargo.toml`; `HARBOR_CDN_URL` overrides the public
/// URL clients use to fetch blob bodies.
fn server_config() -> ServerConfig {
    ServerConfig {
        version: env!("CARGO_PKG_VERSION").to_string(),
        cdn_url: config::get().cdn_url.clone(),
        identity: config::get()
            .identity
            .as_ref()
            .map(|server| server.identity.clone()),
    }
}

#[tokio::main]
async fn main() -> ExitCode {
    common_dotenv::load(".env");
    config::init();
    common_telemetry::init();

    // `server`                  -> run the API (gRPC + HTTP) server (default)
    // `server workers [name…]`  -> run the named workers (`all` or no
    //                              names = every worker)
    // `server delete-events|prune-content …` -> operator commands, see `admin::USAGE`
    let rest: Vec<String> = std::env::args().skip(2).collect();
    match std::env::args().nth(1).as_deref() {
        None | Some("serve") => {
            run_server().await;
            ExitCode::SUCCESS
        }
        Some("workers") => {
            run_workers(rest).await;
            ExitCode::SUCCESS
        }
        Some("delete-events") => admin::delete_events(rest).await,
        Some("prune-content") => admin::prune_content(rest).await,
        Some("sync-blob-index") => admin::sync_blob_index(rest).await,
        Some("prune-blobs") => admin::blob_prune(rest).await,
        Some("prune-identities") => admin::identities_prune(rest).await,
        Some(other) => {
            // Startup CLI misuse — plain stderr, logging may not matter yet.
            eprintln!(
                "unknown subcommand: {other}\nusage: server [serve|workers [name…]]\n{}",
                admin::USAGE
            );
            ExitCode::from(USAGE_EXIT_CODE)
        }
    }
}

/// Create Valkey clients when `HARBOR_VALKEY_URL` is set.
async fn valkey_client() -> Result<Option<common_valkey::Clients>, String> {
    let Some(url) = config::get().valkey_url.as_deref() else {
        return Ok(None);
    };

    let client = common_valkey::Clients::connect(url)
        .await
        .map_err(|err| format!("failed to connect to Valkey: {err}"))?;

    Ok(Some(client))
}

/// Run the API server: gRPC + HTTP merged onto a single port.
async fn run_server() {
    common_telemetry::init_metrics("server");
    if let Some(server) = config::get().identity.as_ref() {
        tracing::info!(
            identity = server.identity,
            signing_key = hex::encode(server.signing_key.verifying_key()),
            "server identity loaded"
        );
    }
    let (db, ro_db) = connect_db_with_retry(true).await;
    match valkey_client().await {
        Ok(Some(valkey)) => {
            service::notifications::changes::init(
                valkey.clone(),
                &config::get().server_name,
            );
            service::events::heads_pubsub::init(
                valkey,
                &config::get().server_name,
                db.clone(),
            );
        }
        Ok(None) => {}
        Err(error) => {
            tracing::error!(error, "failed to connect to Valkey");
            return;
        }
    };
    let kafka_producer =
        build_producer().expect("failed to build Kafka producer");
    if let Some(server) = config::get().identity.as_ref() {
        // In the background: the schema may not be there yet on a first
        // install.
        let ctx = ServiceContext::new(
            db.clone(),
            ro_db.clone(),
            kafka_producer.clone(),
        );
        tokio::spawn(async move {
            while let Err(error) = server.import(&ctx).await {
                tracing::warn!(error, "failed to import the server identity");
                tokio::time::sleep(std::time::Duration::from_secs(5)).await;
            }
            tracing::info!("server identity imported");
        });
    }
    let filestore_cfg = ContentFilestoreConfig::from_env()
        .expect("blob store configuration error");
    let filestore = ContentFilestore::new(filestore_cfg).await;
    let server_cfg = server_config();

    let cron = cron::start_jobs(db.clone(), filestore.clone());

    let grpc_router = build_grpc_router(
        db.clone(),
        ro_db.clone(),
        kafka_producer,
        filestore.clone(),
        server_cfg,
    )
    .expect("failed to build gRPC router");
    let http_router = build_routes(db, ro_db, filestore);

    let app = http_router
        .merge(grpc_router)
        .layer(axum::middleware::from_fn(
            crate::service::access_log::access_log_middleware,
        ));

    let listener = tokio::net::TcpListener::bind("0.0.0.0:3000").await.unwrap();
    tracing::info!(addr = "0.0.0.0:3000", "server listening");
    if let Err(err) = axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
    {
        tracing::error!(error = %err, "error serving");
    }

    cron.cancel_and_wait().await;
    common_telemetry::trace::shutdown();
}

/// Resolves on SIGTERM or Ctrl-C so in-flight requests and spans drain.
async fn shutdown_signal() {
    let mut sigterm = tokio::signal::unix::signal(
        tokio::signal::unix::SignalKind::terminate(),
    )
    .expect("failed to listen for SIGTERM");
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = sigterm.recv() => {}
    }
    tracing::info!("shutting down");
}

/// Run background workers concurrently in one process — all of them, or
/// only the ones named in `only`.
async fn run_workers(only: Vec<String>) {
    workers::validate_worker_names(&only);
    common_telemetry::init_metrics("server-workers");
    // Workers write rebuildable caches; skip the WAL flush wait per commit.
    let (db, ro_db) = connect_db_with_retry(false).await;
    match valkey_client().await {
        Ok(Some(valkey)) => {
            service::notifications::changes::init(
                valkey,
                &config::get().server_name,
            );
        }
        Ok(None) => {}
        Err(error) => {
            tracing::error!(error, "failed to connect to Valkey");
            return;
        }
    };
    let kafka_producer =
        build_producer().expect("failed to build Kafka producer");
    let ctx = ServiceContext::new(db, ro_db, kafka_producer);

    workers::run_all_workers(ctx, only).await;
    common_telemetry::trace::shutdown();
}
