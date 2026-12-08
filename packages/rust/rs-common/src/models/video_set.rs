use crate::models::media::MAX_MEDIA_SET_VARIANTS;
use crate::models::protos_v2::VideoSet;
use crate::models::validate::{self, SliceConfig, SliceError, Validate};
use crate::models::video;
use std::fmt;

impl Validate for VideoSet {
    type Error = ValidationError;

    fn validate_check<E, F>(&self, errors: &mut Vec<E>, map_err: F)
    where
        F: Fn(Self::Error) -> E,
    {
        validate::slice2(
            &self.videos,
            errors,
            |err| map_err(ValidationError::Videos(err)),
            |index, error| map_err(ValidationError::VideosItem { index, error }),
            SliceConfig {
                // Require at least one video
                min_len: Some(1),
                max_len: Some(MAX_MEDIA_SET_VARIANTS),
            },
            |video, errors, map_err| video.validate_check(errors, map_err),
        );
    }
}

#[derive(Debug)]
#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]
#[cfg_attr(feature = "uniffi", uniffi(name = "VideoSetValidationError"))]
pub enum ValidationError {
    Videos(SliceError),
    VideosItem {
        index: u32,
        error: video::ValidationError,
    },
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ValidationError::Videos(err) => write!(f, "videos {err}"),
            ValidationError::VideosItem { index, error } => write!(f, "videos {index}-th {error}"),
        }
    }
}
