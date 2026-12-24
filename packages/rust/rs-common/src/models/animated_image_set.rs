use crate::models::animated_image;
use crate::models::media::MAX_MEDIA_SET_VARIANTS;
use crate::models::protos_v2::AnimatedImageSet;
use crate::models::validate::{self, SliceConfig, SliceError, Validate};
use std::fmt;

impl Validate for AnimatedImageSet {
    type Error = ValidationError;

    fn validate_check<E, F>(&self, errors: &mut Vec<E>, map_err: F)
    where
        F: Fn(Self::Error) -> E,
    {
        validate::slice2(
            &self.images,
            errors,
            |err| map_err(ValidationError::Images(err)),
            |index, error| map_err(ValidationError::ImagesItem { index, error }),
            SliceConfig {
                // Require at least one animated image
                min_len: Some(1),
                max_len: Some(MAX_MEDIA_SET_VARIANTS),
            },
            |image, errors, map_err| image.validate_check(errors, map_err),
        );
    }
}

#[derive(Debug)]
#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]
#[cfg_attr(feature = "uniffi", uniffi(name = "AnimatedImageSetValidationError"))]
pub enum ValidationError {
    Images(SliceError),
    ImagesItem {
        index: u32,
        error: animated_image::ValidationError,
    },
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ValidationError::Images(err) => write!(f, "animated images {err}"),
            ValidationError::ImagesItem { index, error } => {
                write!(f, "animated images {index}-th {error}")
            }
        }
    }
}
