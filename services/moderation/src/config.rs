//! Moderation service configuration sourced from the environment.

use std::env;
use std::sync::OnceLock;

/// API version for the GA Azure text/image endpoints.
const DEFAULT_AZURE_API_VERSION: &str = "2024-09-01";
/// The multimodal (`imageWithText`) Azure endpoint is preview-only.
const DEFAULT_AZURE_MULTIMODAL_API_VERSION: &str = "2024-09-15-preview";
/// Default PhotoDNA endpoint, also used by the manual PhotoDNA test.
pub(crate) const DEFAULT_PHOTODNA_ENDPOINT: &str =
    "https://api.microsoftmoderator.com/photodna/v1.0";

/// NCMEC CyberTipline reporting configuration.
pub struct NcmecConfig {
    /// Web service root (used to set testing or production endpoints)
    pub endpoint: String,
    pub username: String,
    pub password: String,
    pub reporter_email: String,
    pub reporter_first_name: Option<String>,
    pub reporter_last_name: Option<String>,
}

/// Azure AI Content Safety credentials and API versions.
pub struct AzureConfig {
    /// Resource endpoint (`HARBOR_AZURE_CONTENT_SAFETY_ENDPOINT`).
    pub endpoint: String,
    /// API key (`HARBOR_AZURE_CONTENT_SAFETY_KEY`).
    pub key: String,
    /// api-version for the text/image endpoints
    /// (`HARBOR_AZURE_CONTENT_SAFETY_API_VERSION`).
    pub api_version: String,
    /// api-version for the multimodal endpoint
    /// (`HARBOR_AZURE_CONTENT_SAFETY_MULTIMODAL_API_VERSION`).
    pub multimodal_api_version: String,
}

pub struct Config {
    /// Postgres connection URL (`HARBOR_DATABASE_URL`).
    pub database_url: String,
    /// Postgres read-only connection URL (`HARBOR_DATABASE_URL_RO`).
    pub ro_database_url: Option<String>,
    /// Schema owning this service's tables
    /// (`HARBOR_MODERATION_DATABASE_SCHEMA`).
    pub database_schema: String,
    /// Maximum size of the Postgres connection pool
    /// (`HARBOR_DATABASE_MAX_CONNECTIONS`).
    pub database_max_connections: u32,
    /// Hex 32-byte ed25519 seed labels events are signed with
    /// (`HARBOR_MODERATION_SIGNING_KEY`).
    pub signing_key: String,
    /// Hex identity string this service publishes under
    /// (`HARBOR_MODERATION_IDENTITY`).
    pub identity: String,
    /// gRPC server URLs to bootstrap from and publish to
    /// (`HARBOR_MODERATION_SERVERS`, comma delimited).
    pub servers: Vec<String>,
    /// Azure Content Safety configuration. `None` disables automated
    /// content scoring.
    pub azure: Option<AzureConfig>,
    /// PhotoDNA subscription key (`HARBOR_PHOTODNA_KEY`). `None`
    /// disables PhotoDNA and the service moderates with Azure alone.
    pub photodna_key: Option<String>,
    /// PhotoDNA endpoint (`HARBOR_PHOTODNA_ENDPOINT`).
    pub photodna_endpoint: String,
    /// NCMEC CyberTipline reporting. `None` disables reporting CSAM matches
    /// to NCMEC, as well as the quarantine storage bucket.
    pub ncmec: Option<NcmecConfig>,
    /// Harbor web app base URL, used to link reported posts.
    pub app_url: Option<String>,
}

static CONFIG: OnceLock<Config> = OnceLock::new();

/// Read and validate the environment into the process-wide [`Config`].
/// Called once at startup, after dotenv load.
pub fn init() -> Result<&'static Config, String> {
    let identity = required("HARBOR_MODERATION_IDENTITY")?.trim().to_string();
    if identity.is_empty() {
        return Err("HARBOR_MODERATION_IDENTITY is empty".to_string());
    }

    let config = Config {
        database_url: env::var("HARBOR_DATABASE_URL")
            .unwrap_or_else(|_| "postgres://postgres:testing@localhost:5432".to_string()),
        ro_database_url: env::var("HARBOR_DATABASE_URL_RO").ok(),
        database_schema: env::var("HARBOR_MODERATION_DATABASE_SCHEMA")
            .unwrap_or_else(|_| "moderation".to_string()),
        database_max_connections: env::var("HARBOR_DATABASE_MAX_CONNECTIONS")
            .ok()
            .and_then(|s| s.trim().parse().ok())
            .unwrap_or(20),
        signing_key: required("HARBOR_MODERATION_SIGNING_KEY")?
            .trim()
            .to_string(),
        identity,
        servers: required_list("HARBOR_MODERATION_SERVERS")?,
        azure: azure_config()?,
        photodna_key: optional("HARBOR_PHOTODNA_KEY"),
        photodna_endpoint: env::var("HARBOR_PHOTODNA_ENDPOINT")
            .unwrap_or_else(|_| DEFAULT_PHOTODNA_ENDPOINT.to_string()),
        ncmec: ncmec_config()?,
        app_url: optional("HARBOR_MODERATION_APP_URL")
            .map(|url| url.trim_end_matches('/').to_string()),
    };
    Ok(CONFIG.get_or_init(|| config))
}

/// The startup-validated configuration.
pub fn get() -> &'static Config {
    CONFIG.get().expect("config::init not called")
}

fn azure_config() -> Result<Option<AzureConfig>, String> {
    match (
        optional("HARBOR_AZURE_CONTENT_SAFETY_ENDPOINT"),
        optional("HARBOR_AZURE_CONTENT_SAFETY_KEY"),
    ) {
        (Some(endpoint), Some(key)) => Ok(Some(AzureConfig {
            endpoint,
            key,
            api_version: env::var("HARBOR_AZURE_CONTENT_SAFETY_API_VERSION")
                .unwrap_or_else(|_| DEFAULT_AZURE_API_VERSION.to_string()),
            multimodal_api_version: env::var("HARBOR_AZURE_CONTENT_SAFETY_MULTIMODAL_API_VERSION")
                .unwrap_or_else(|_| DEFAULT_AZURE_MULTIMODAL_API_VERSION.to_string()),
        })),
        (None, None) => Ok(None),
        _ => Err("HARBOR_AZURE_CONTENT_SAFETY_ENDPOINT and \
                  HARBOR_AZURE_CONTENT_SAFETY_KEY must be set together"
            .to_string()),
    }
}

fn ncmec_config() -> Result<Option<NcmecConfig>, String> {
    let (username, password) = match (
        optional("HARBOR_NCMEC_USERNAME"),
        optional("HARBOR_NCMEC_PASSWORD"),
    ) {
        (Some(username), Some(password)) => (username, password),
        (None, None) => return Ok(None),
        _ => {
            return Err("HARBOR_NCMEC_USERNAME and HARBOR_NCMEC_PASSWORD \
                        must be set together"
                .to_string());
        }
    };
    let endpoint = optional("HARBOR_NCMEC_ENDPOINT")
        .ok_or("HARBOR_NCMEC_ENDPOINT is required when NCMEC credentials are set")?;
    let reporter_email = optional("HARBOR_NCMEC_REPORTER_EMAIL")
        .ok_or("HARBOR_NCMEC_REPORTER_EMAIL is required when NCMEC credentials are set")?;
    Ok(Some(NcmecConfig {
        endpoint: endpoint.trim_end_matches('/').to_string(),
        username,
        password,
        reporter_email,
        reporter_first_name: optional("HARBOR_NCMEC_REPORTER_FIRST_NAME"),
        reporter_last_name: optional("HARBOR_NCMEC_REPORTER_LAST_NAME"),
    }))
}

fn required(name: &str) -> Result<String, String> {
    env::var(name).map_err(|_| format!("{name} is not set"))
}

fn optional(name: &str) -> Option<String> {
    env::var(name)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

/// A required comma-delimited list; must contain at least one entry.
fn required_list(name: &str) -> Result<Vec<String>, String> {
    let items: Vec<String> = required(name)?
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    if items.is_empty() {
        return Err(format!("{name} is empty"));
    }
    Ok(items)
}
