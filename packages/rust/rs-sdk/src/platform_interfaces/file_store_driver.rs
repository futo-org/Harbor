//! Errors for file store drivers.

use std::fmt;

pub const MAX_SEGMENT_BYTES: usize = 128;
pub const MAX_PATH_BYTES: usize = 1024;

/// File store drivers should use these error codes. Implementations may
/// fall back to [`FileStoreErrorCode::Io`] even when a more specific code
/// applies.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum FileStoreErrorCode {
    InvalidOwner,
    InvalidPath,
    /// A file was found where a directory was expected, or vice versa.
    PathConflict,
    Permission,
    /// A file or directory is temporarily inaccessible.
    Busy,
    TooBig,
    OutOfSpace,
    Io,
}

impl fmt::Display for FileStoreErrorCode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::InvalidOwner => "invalid owner",
            Self::InvalidPath => "invalid path",
            Self::PathConflict => "path conflict",
            Self::Permission => "permission",
            Self::Busy => "busy",
            Self::TooBig => "too big",
            Self::OutOfSpace => "out of space",
            Self::Io => "io",
        })
    }
}

/// File store drivers should only use this type for errors.
#[derive(Debug, thiserror::Error)]
#[error("{message}")]
pub struct FileStoreError {
    pub code: FileStoreErrorCode,
    pub message: String,
    #[source]
    pub source: Option<crate::errors::Source>,
}

impl FileStoreError {
    pub fn new(code: FileStoreErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            source: None,
        }
    }
}
