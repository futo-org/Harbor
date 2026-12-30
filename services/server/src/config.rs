//! Server configuration sourced from the environment.

use std::sync::OnceLock;
use std::time::Duration;

use crate::service::server::identity::ServerIdentity;

pub struct Config {
    /// The canonical URL of this server (`HARBOR_SERVER_NAME`). Also
    /// stamped as the source on produced Kafka events.
    pub server_name: String,
    /// Accepted auth token audiences (`HARBOR_ALLOW_HOSTS`, comma
    /// delimited). Defaults to [`Config::server_name`].
    pub allow_hosts: Vec<String>,
    /// Postgres connection URL (`HARBOR_DATABASE_URL`).
    pub database_url: String,
    /// Postgres read-only connection URL (`HARBOR_DATABASE_URL_RO`).
    pub ro_database_url: Option<String>,
    /// Maximum size of the Postgres connection pool
    /// (`HARBOR_DATABASE_MAX_CONNECTIONS`).
    pub database_max_connections: u32,
    /// Public URL clients use to fetch blob bodies (`HARBOR_CDN_URL`).
    pub cdn_url: String,
    /// Base URL of the internal scraper service (`HARBOR_SCRAPER_URL`).
    pub scraper_url: String,
    /// Hex identity string of the trusted moderation service
    /// (`HARBOR_MODERATION_IDENTITY`). `None` means no content labels.
    pub trusted_moderator: Option<String>,
    /// This server's own identity. `None` means it has none.
    pub identity: Option<ServerIdentity>,
    /// Valkey URL for live sync (`HARBOR_VALKEY_URL`). `None` turns it off.
    pub valkey_url: Option<String>,
    /// Whether `put_events` requires an auth token
    /// (`HARBOR_PUT_EVENTS_REQUIRE_AUTH`).
    pub put_events_require_auth: bool,
    /// Gravity constant used in the reaction_count_decay function.
    ///
    /// Essentially the higher the number the larger the impact of the decay.
    ///
    /// If this is set it overwrite the usage of dynamic gravity. If this is not
    /// set the dynamic gravity is used, see
    /// `dynamic_feeds_gravity_per_reaction`.
    pub feeds_gravity: Option<f64>,
    /// Dynamic gravity per reaction.
    ///
    /// This is used in computing the dynamic gravity value, using the formula:
    /// `G = #R * feeds_gravity_per_reaction`. Where G is the computed gravity
    /// value and #R is the number of reactions made in the last
    /// `dynamic_feeds_gravity_consideration_time`.
    ///
    /// If `feeds_gravity` is set dynamic gravity is ignored (including this
    /// setting).
    pub dynamic_feeds_gravity_per_reaction: f64,
    /// The number of hours in which to consider the reactions to compute the
    /// dynamic gravity value. See `dynamic_feeds_gravity_per_reaction`.
    pub dynamic_feeds_gravity_consideration_time: Duration,
    /// How often the decayed reaction counts should be updated.
    pub feed_count_update_frequency: Duration,
    /// How much time events should be considered before their decayed reaction
    /// count is set to zero.
    pub feeds_gravity_expire: Duration,
    /// Duration in which unused blobs are not yet pruned, with the assumption
    /// that an event will be stored that uses the blob in this time.
    pub blob_prune_grace: Duration,
    /// Whether or not blob pruning should actually delete any blobs.
    ///
    /// If set to false the blobs will be removed from the content stored. If set
    /// to true the blob that would be removed are not actually removed, but
    /// are logged if they were.
    ///
    /// Defaults to false.
    pub blob_prune_dry_run: bool,
    /// Grace duration for when a deleted identity's data is not yet deleted.
    pub identity_prune_grace: Duration,
    /// Whether or not identity pruning should actually delete any data.
    ///
    /// If set to false the data related to deleted identities will be removed
    /// (events, content and blobs). If set to false the data that would be
    /// removed is not actually removed, but is logged if they were.
    ///
    /// Defaults to false.
    pub identity_prune_dry_run: bool,
    /// Header the reverse proxy puts the client address in
    /// (`HARBOR_CLIENT_IP_HEADER`).
    pub client_ip_header: Option<String>,
    /// The commit this server was built from (`HARBOR_COMMIT`), set by the
    /// chart. Served on `/version`. `None` outside the cluster.
    pub commit: Option<String>,
}

/// An environment variable, trimmed. `None` when unset or empty.
fn env_non_empty(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

impl Config {
    /// The identities whose `Labels` events this server serves: its own, and
    /// the trusted moderation service's while that is still configured.
    pub fn trusted_labelers(&self) -> Vec<&str> {
        let mut labelers: Vec<&str> = Vec::new();
        if let Some(server) = &self.identity {
            labelers.push(&server.identity);
        }
        if let Some(moderator) = self.trusted_moderator.as_deref()
            && !labelers.contains(&moderator)
        {
            labelers.push(moderator);
        }
        labelers
    }
}

static CONFIG: OnceLock<Config> = OnceLock::new();

/// Read the environment into the process-wide [`Config`]. Called once at
/// startup, after dotenv load.
pub fn init() -> &'static Config {
    CONFIG.get_or_init(|| {
        let server_name = std::env::var("HARBOR_SERVER_NAME")
            .unwrap_or_else(|_| "http://localhost:3000".to_string());
        Config {
            allow_hosts: match std::env::var("HARBOR_ALLOW_HOSTS") {
                Ok(hosts) => hosts
                    .split(',')
                    .map(str::trim)
                    .filter(|host| !host.is_empty())
                    .map(str::to_string)
                    .collect(),
                Err(_) => vec![server_name.clone()],
            },
            database_url: std::env::var("HARBOR_DATABASE_URL").unwrap_or_else(
                |_| "postgres://postgres:testing@localhost:5432".to_string(),
            ),
            ro_database_url: std::env::var("HARBOR_DATABASE_URL_RO").ok(),
            database_max_connections: std::env::var(
                "HARBOR_DATABASE_MAX_CONNECTIONS",
            )
            .ok()
            .and_then(|s| s.trim().parse().ok())
            .unwrap_or(100),
            cdn_url: std::env::var("HARBOR_CDN_URL")
                .unwrap_or_else(|_| "http://localhost:3000".to_string()),
            scraper_url: std::env::var("HARBOR_SCRAPER_URL")
                .unwrap_or_else(|_| "http://localhost:8855".to_string()),
            trusted_moderator: std::env::var("HARBOR_MODERATION_IDENTITY")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            identity: ServerIdentity::load(
                env_non_empty("HARBOR_SERVER_IDENTITY_EVENTS_PATH"),
                env_non_empty("HARBOR_SERVER_SIGNING_KEY"),
            )
            .unwrap_or_else(|err| panic!("{err}")),
            valkey_url: std::env::var("HARBOR_VALKEY_URL")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            put_events_require_auth: std::env::var(
                "HARBOR_PUT_EVENTS_REQUIRE_AUTH",
            )
            .is_ok_and(|s| matches!(s.trim(), "1" | "true")),
            feeds_gravity: std::env::var("HARBOR_FEEDS_GRAVITY")
                .ok()
                .and_then(|s| s.trim().parse().ok()),
            dynamic_feeds_gravity_per_reaction: std::env::var(
                "HARBOR_FEEDS_GRAVITY_PER_REACTION",
            )
            .ok()
            .and_then(|s| s.trim().parse().ok())
            .unwrap_or(0.0005),
            dynamic_feeds_gravity_consideration_time: Duration::from_hours(
                std::env::var("HARBOR_FEEDS_GRAVITY_HOURS")
                    .ok()
                    .and_then(|s| s.trim().parse().ok())
                    .unwrap_or(24),
            ),
            feed_count_update_frequency: Duration::from_secs(
                std::env::var(
                    "HARBOR_FEEDS_GRAVITY_COUNTS_UPDATE_FREQUENCY_SECS",
                )
                .ok()
                .and_then(|s| s.trim().parse().ok())
                .unwrap_or(5 * 60), // 5 minutes (as seconds).
            ),
            feeds_gravity_expire: Duration::from_hours(
                std::env::var("HARBOR_FEEDS_GRAVITY_EXPIRE_HOURS")
                    .ok()
                    .and_then(|s| s.trim().parse().ok())
                    .unwrap_or(7 * 24), // 1 week.
            ),
            blob_prune_grace: Duration::from_hours(
                std::env::var("HARBOR_BLOB_PRUNE_GRACE_HOURS")
                    .ok()
                    .and_then(|s| s.trim().parse().ok())
                    .unwrap_or(3 * 24), // 3 days.
            ),
            blob_prune_dry_run: std::env::var("HARBOR_BLOB_PRUNE_DRY_RUN")
                .ok()
                .and_then(|s| s.trim().parse().ok())
                .unwrap_or(false),
            identity_prune_grace: Duration::from_hours(
                std::env::var("HARBOR_DELETED_IDENTITY_PRUNE_GRACE_HOURS")
                    .ok()
                    .and_then(|s| s.trim().parse().ok())
                    .unwrap_or(24), // 1 day.
            ),
            identity_prune_dry_run: std::env::var(
                "HARBOR_IDENTITY_PRUNE_DRY_RUN",
            )
            .ok()
            .and_then(|s| s.trim().parse().ok())
            .unwrap_or(false),
            client_ip_header: std::env::var("HARBOR_CLIENT_IP_HEADER")
                .ok()
                .map(|s| s.trim().to_ascii_lowercase())
                .filter(|s| !s.is_empty()),
            commit: std::env::var("HARBOR_COMMIT")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            server_name,
        }
    })
}

/// The startup-loaded configuration. Unit tests don't run `main`, so
/// under test this initializes on first use instead.
pub fn get() -> &'static Config {
    #[cfg(test)]
    {
        init()
    }
    #[cfg(not(test))]
    {
        CONFIG.get().expect("config::init not called")
    }
}
