use std::fmt;

use crate::models::protos_v2::Video;
use crate::models::validate::{self, IntConfig, IntError, Validate};
use crate::models::{blob, image_set};

impl Validate for Video {
    type Error = ValidationError;

    fn validate_check<E, F>(&self, errors: &mut Vec<E>, map_err: F)
    where
        F: Fn(Self::Error) -> E,
    {
        let Video {
            blob,
            thumbnails,
            duration_ms,
            width,
            height,
        } = self;

        let duration_ms = *duration_ms as i64;
        let width = *width as i64;
        let height = *height as i64;

        if let Some(blob) = blob {
            blob.validate_check(errors, |err| map_err(ValidationError::Blob(err)));

            // Videos are required to be H.264 MP4 for the widest platform support
            if blob.mime_type != "video/mp4" {
                errors.push(map_err(ValidationError::MimeTypeUnsupported));
            }
        } else {
            errors.push(map_err(ValidationError::BlobMissing));
        }

        if let Some(thumbnails) = thumbnails {
            thumbnails.validate_check(errors, |err| map_err(ValidationError::Thumbnails(err)));
        } else {
            errors.push(map_err(ValidationError::ThumbnailsMissing));
        }

        validate::int(
            duration_ms,
            errors,
            |err| map_err(ValidationError::DurationMs(err)),
            IntConfig {
                min: Some(0),
                ..Default::default()
            },
        );

        validate::int(
            width,
            errors,
            |err| map_err(ValidationError::Width(err)),
            IntConfig {
                min: Some(0),
                ..Default::default()
            },
        );

        validate::int(
            height,
            errors,
            |err| map_err(ValidationError::Height(err)),
            IntConfig {
                min: Some(0),
                ..Default::default()
            },
        );
    }
}

#[derive(Debug)]
#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]
#[cfg_attr(feature = "uniffi", uniffi(name = "VideoValidationError"))]
pub enum ValidationError {
    Blob(blob::ValidationError),
    BlobMissing,
    MimeTypeUnsupported,
    Thumbnails(image_set::ValidationError),
    ThumbnailsMissing,
    DurationMs(IntError),
    Width(IntError),
    Height(IntError),
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ValidationError::Blob(err) => write!(f, "blob {err}"),
            ValidationError::BlobMissing => write!(f, "blob is missing"),
            ValidationError::MimeTypeUnsupported => {
                write!(
                    f,
                    "blob mime type is unsupported, only video/mp4 is supported"
                )
            }
            ValidationError::Thumbnails(err) => write!(f, "thumbnails {err}"),
            ValidationError::ThumbnailsMissing => write!(f, "thumbnails are missing"),
            ValidationError::DurationMs(err) => write!(f, "duration ms {err}"),
            ValidationError::Width(err) => write!(f, "width {err}"),
            ValidationError::Height(err) => write!(f, "height {err}"),
        }
    }
}
