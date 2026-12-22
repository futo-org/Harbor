//! Rust client for the Polycentric protocol. See the README.

mod actor;
mod client;
mod event_repository;
mod key_pair;

pub use actor::{CreatedEvent, PolycentricActor, ServerPushResult, SyncStrategy};
pub use client::PolycentricClient;
pub use event_repository::{EventRepository, EventRow, MemoryEventRepository};
pub use key_pair::KeyPair;
pub use polycentric_common::models::{collections, protos_v2 as proto};
pub use polycentric_core::api::CoreError;

/// What can go wrong in the SDK.
#[derive(Debug)]
pub enum Error {
    /// The core rejected or failed an operation.
    Core(CoreError),
    /// The event storage failed.
    Storage(String),
    /// The actor cannot act yet, e.g. its identity chain is not known
    /// locally or does not authorize its key. Syncing may fix it.
    NotReady(String),
    /// Bytes that should have been a protocol message were not.
    Decode(String),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::Core(err) => write!(f, "{err}"),
            Error::Storage(err) => write!(f, "storage: {err}"),
            Error::NotReady(err) => write!(f, "not ready: {err}"),
            Error::Decode(err) => write!(f, "decode: {err}"),
        }
    }
}

impl std::error::Error for Error {}

impl From<CoreError> for Error {
    fn from(err: CoreError) -> Self {
        Error::Core(err)
    }
}

impl From<prost::DecodeError> for Error {
    fn from(err: prost::DecodeError) -> Self {
        Error::Decode(err.to_string())
    }
}
