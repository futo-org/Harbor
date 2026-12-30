//! Configuration sourced from the environment.

use std::env;

const DEFAULT_AZURE_API_VERSION: &str = "2024-09-01";
const DEFAULT_AZURE_MULTIMODAL_API_VERSION: &str = "2024-09-15-preview";

pub struct Config {
    /// Hex identity string the bot reports as
    /// (`HARBOR_MODERATION_BOT_IDENTITY`).
    pub identity: String,
    /// Hex-encoded 32-byte ed25519 seed of one of that identity's signing
    /// keys (`HARBOR_MODERATION_BOT_SIGNING_KEY`).
    pub signing_key: String,
    /// Comma-separated gRPC URLs of the servers to report to
    /// (`HARBOR_MODERATION_BOT_SERVERS`).
    pub servers: Vec<String>,
    /// Azure AI Content Safety endpoint
    /// (`HARBOR_AZURE_CONTENT_SAFETY_ENDPOINT`).
    pub azure_endpoint: String,
    /// Azure AI Content Safety API key (`HARBOR_AZURE_CONTENT_SAFETY_KEY`).
    pub azure_key: String,
    /// api-version for the text/image endpoints
    /// (`HARBOR_AZURE_CONTENT_SAFETY_API_VERSION`).
    pub azure_api_version: String,
    /// api-version for the multimodal endpoint
    /// (`HARBOR_AZURE_CONTENT_SAFETY_MULTIMODAL_API_VERSION`).
    pub azure_multimodal_api_version: String,
}

/// Read and validate the environment. Called once at startup, after dotenv
/// load.
pub fn init() -> Result<Config, String> {
    let servers: Vec<String> = required("HARBOR_MODERATION_BOT_SERVERS")?
        .split(',')
        .map(|server| server.trim().to_string())
        .filter(|server| !server.is_empty())
        .collect();
    if servers.is_empty() {
        return Err("HARBOR_MODERATION_BOT_SERVERS is empty".to_string());
    }
    Ok(Config {
        identity: required("HARBOR_MODERATION_BOT_IDENTITY")?,
        signing_key: required("HARBOR_MODERATION_BOT_SIGNING_KEY")?,
        servers,
        azure_endpoint: required("HARBOR_AZURE_CONTENT_SAFETY_ENDPOINT")?,
        azure_key: required("HARBOR_AZURE_CONTENT_SAFETY_KEY")?,
        azure_api_version: env::var("HARBOR_AZURE_CONTENT_SAFETY_API_VERSION")
            .unwrap_or_else(|_| DEFAULT_AZURE_API_VERSION.to_string()),
        azure_multimodal_api_version: env::var(
            "HARBOR_AZURE_CONTENT_SAFETY_MULTIMODAL_API_VERSION",
        )
        .unwrap_or_else(|_| DEFAULT_AZURE_MULTIMODAL_API_VERSION.to_string()),
    })
}

fn required(name: &str) -> Result<String, String> {
    env::var(name)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| format!("{name} is not set"))
}
