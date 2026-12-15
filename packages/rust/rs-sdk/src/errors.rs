//! Errors returned by the SDK.

/// The underlying error that caused an [`Error`], when there is one.
pub type Source = Box<dyn std::error::Error + Send + Sync + 'static>;

pub type Result<T, E = Error> = std::result::Result<T, E>;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// An Ed25519 key or signature does not have the expected length.
    #[error("{0}")]
    InvalidKeyLength(String),

    /// An Ed25519 signature failed verification.
    #[error("{0}")]
    InvalidSignature(String),

    /// Encrypting stored data failed.
    #[error("{message}")]
    Encryption {
        message: String,
        #[source]
        source: Option<Source>,
    },

    /// Decrypting stored data failed.
    #[error("{message}")]
    Decryption {
        message: String,
        #[source]
        source: Option<Source>,
    },

    /// The SDK was configured incorrectly.
    #[error("{message}")]
    Configuration {
        message: String,
        #[source]
        source: Option<Source>,
    },

    /// A storage driver operation failed.
    #[error("{message}")]
    Database {
        message: String,
        #[source]
        source: Option<Source>,
    },

    /// A query, or decoding its result, failed.
    #[error("{message}")]
    Query {
        message: String,
        #[source]
        source: Option<Source>,
    },

    /// The server is already on the identity document.
    #[error("Server already added")]
    ServerAlreadyAdded,

    /// An HTTP request failed (non-200 status).
    #[error("{message}")]
    Http {
        message: String,
        #[source]
        source: Option<Source>,
    },
}
