//! Rust SDK for the Polycentric protocol.
//!
//! The SDK is built on top of `polycentric-core`, which signs and validates
//! events, resolves identities, runs queries and talks to servers over gRPC.
//! On top of the core, the SDK manages logins/identities, pairing sessions,
//! keys, local storage, and syncing events/blobs.
//!
//! The Polycentric protocol messages are described in Protobuf, and come from
//! `polycentric-common`.
//!
//! The SDK requires event and blob storage implementations provided using
//! traits defined in [`platform_interfaces`].

pub mod constants;
pub mod data_store;
pub mod errors;
pub mod platform_interfaces;
pub mod utils;

pub use errors::{Error, Result};
