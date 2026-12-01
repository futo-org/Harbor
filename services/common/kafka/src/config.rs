use std::env;

use rdkafka::config::ClientConfig;

/// Apply the broker, security protocol, and SASL settings shared by
/// every client to `config`.
///
/// SASL properties (`sasl.mechanism`, `sasl.username`, `sasl.password`) are
/// only set when their corresponding environment variables are explicitly
/// configured.
pub(crate) fn set_defaults(config: &mut ClientConfig) {
    let brokers = env::var("HARBOR_KAFKA_BROKERS").unwrap_or_else(|_| "localhost:9092".to_string());
    config.set("bootstrap.servers", brokers).set(
        "security.protocol",
        env::var("HARBOR_KAFKA_SECURITY_PROTOCOL").unwrap_or_else(|_| "PLAINTEXT".to_string()),
    );

    if let Ok(value) = env::var("HARBOR_KAFKA_SASL_MECHANISM") {
        config.set("sasl.mechanism", value);
    }
    if let Ok(value) = env::var("HARBOR_KAFKA_SASL_USERNAME") {
        config.set("sasl.username", value);
    }
    if let Ok(value) = env::var("HARBOR_KAFKA_SASL_PASSWORD") {
        config.set("sasl.password", value);
    }

    // TLS client auth, as inline PEM so certs can come from the environment.
    if let Ok(value) = env::var("HARBOR_KAFKA_SSL_CA") {
        config.set("ssl.ca.pem", value);
    }
    if let Ok(value) = env::var("HARBOR_KAFKA_SSL_CERTIFICATE") {
        config.set("ssl.certificate.pem", value);
    }
    if let Ok(value) = env::var("HARBOR_KAFKA_SSL_KEY") {
        config.set("ssl.key.pem", value);
    }
    if let Ok(value) = env::var("HARBOR_KAFKA_LINGER_MS") {
        config.set("linger.ms", value);
    }
    config.set("message.max.bytes", "4194304");

    config.set(
        "broker.address.family",
        env::var("HARBOR_KAFKA_BROKER_ADDRESS_FAMILY").unwrap_or_else(|_| "any".to_string()),
    );
}

/// Prefix `name` with `HARBOR_KAFKA_CLUSTER_ID` (as `{id}.{name}`) so multiple
/// clusters can share one broker. No prefix when unset or empty.
pub fn prefixed(name: &str) -> String {
    match env::var("HARBOR_KAFKA_CLUSTER_ID") {
        Ok(id) if !id.is_empty() => format!("{id}.{name}"),
        _ => name.to_string(),
    }
}

/// Consumer `auto.offset.reset`, overridable via
/// `HARBOR_KAFKA_AUTO_OFFSET_RESET` (used in moderation integration test).
pub(crate) fn auto_offset_reset() -> String {
    env::var("HARBOR_KAFKA_AUTO_OFFSET_RESET").unwrap_or_else(|_| "latest".to_string())
}

/// Consumer `max.poll.interval.ms`, overridable via
/// `HARBOR_KAFKA_MAX_POLL_INTERVAL_MS`. Above librdkafka's 5m default
/// so a consumer blocked on one slow statement isn't evicted.
pub(crate) fn max_poll_interval_ms() -> String {
    env::var("HARBOR_KAFKA_MAX_POLL_INTERVAL_MS").unwrap_or_else(|_| "1800000".to_string())
}

/// Consumer `auto.commit.interval.ms`, overridable via
/// `HARBOR_KAFKA_AUTO_COMMIT_INTERVAL_MS`.
pub(crate) fn auto_commit_interval_ms() -> String {
    env::var("HARBOR_KAFKA_AUTO_COMMIT_INTERVAL_MS").unwrap_or_else(|_| "5000".to_string())
}

/// Consumer `fetch.min.bytes`, set via `HARBOR_KAFKA_FETCH_MIN_BYTES`.
pub(crate) fn fetch_min_bytes() -> Option<String> {
    env::var("HARBOR_KAFKA_FETCH_MIN_BYTES").ok()
}

/// Consumer `fetch.wait.max.ms`, set via `HARBOR_KAFKA_FETCH_WAIT_MAX_MS`.
pub(crate) fn fetch_wait_max_ms() -> Option<String> {
    env::var("HARBOR_KAFKA_FETCH_WAIT_MAX_MS").ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// One test covering all cases: `set_var` mutates process-global state,
    /// so the cluster id variable must not be toggled from parallel tests.
    #[test]
    fn prefixed_applies_cluster_id() {
        // SAFETY: the only test in this crate touching the environment.
        unsafe { env::set_var("HARBOR_KAFKA_CLUSTER_ID", "staging") };
        assert_eq!(prefixed("events"), "staging.events");

        unsafe { env::set_var("HARBOR_KAFKA_CLUSTER_ID", "") };
        assert_eq!(prefixed("events"), "events");

        unsafe { env::remove_var("HARBOR_KAFKA_CLUSTER_ID") };
        assert_eq!(prefixed("events"), "events");
    }
}
