//! Application id, with its version, sent with gRPC requests.

use std::sync::RwLock;

use tonic::metadata::AsciiMetadataValue;

use crate::lock::RwLockRecover;

pub const HEADER: &str = "x-harbor-application-id";

#[derive(Default)]
struct Application {
    id: Option<String>,
    version: Option<String>,
    /// `id`, or `id@version` when there is a version.
    header: Option<AsciiMetadataValue>,
}

impl Application {
    /// Ids that are not valid header values are not sent, and neither is a
    /// version without an id.
    fn update(&mut self) {
        self.header = self.id.as_ref().and_then(|id| match &self.version {
            Some(version) => format!("{id}@{version}").parse().ok(),
            None => id.parse().ok(),
        });
    }
}

static APPLICATION: RwLock<Application> = RwLock::new(Application {
    id: None,
    version: None,
    header: None,
});

pub fn set_application_id(id: Option<String>) {
    let mut application = APPLICATION.write_recover();
    application.id = id.filter(|id| !id.is_empty());
    application.update();
}

pub fn set_application_version(version: Option<String>) {
    let mut application = APPLICATION.write_recover();
    application.version = version.filter(|version| !version.is_empty());
    application.update();
}

/// The value of [`HEADER`]: `id`, or `id@version`.
pub fn application_id() -> Option<AsciiMetadataValue> {
    APPLICATION.read_recover().header.clone()
}
