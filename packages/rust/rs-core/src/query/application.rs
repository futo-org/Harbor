//! Application id sent with gRPC requests.

use std::sync::RwLock;

use tonic::metadata::AsciiMetadataValue;

use crate::lock::RwLockRecover;

pub const HEADER: &str = "x-harbor-application-id";

static APPLICATION_ID: RwLock<Option<AsciiMetadataValue>> = RwLock::new(None);

/// Ids that are not valid header values are not sent.
pub fn set_application_id(id: Option<String>) {
    let value = id
        .filter(|id| !id.is_empty())
        .and_then(|id| id.parse().ok());
    *APPLICATION_ID.write_recover() = value;
}

pub fn application_id() -> Option<AsciiMetadataValue> {
    APPLICATION_ID.read_recover().clone()
}
