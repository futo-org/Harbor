use std::fmt;

use crate::models::protos_v2::ImageSet;
use crate::models::validate::{self, SliceConfig, SliceError, Validate};
use crate::models::{image, video};

impl Validate for ImageSet {
    type Error = ValidationError;

    fn validate_check<E, F>(&self, errors: &mut Vec<E>, map_err: F)
    where
        F: Fn(Self::Error) -> E,
    {
        let ImageSet { images, video } = self;
        validate::slice2(
            images,
            errors,
            |err| map_err(ValidationError::Images(err)),
            |index, error| map_err(ValidationError::ImagesItem { index, error }),
            SliceConfig {
                max_len: Some(10),
                ..Default::default()
            },
            |image, errors, map_err| image.validate_check(errors, map_err),
        );
        if let Some(video) = video {
            video.validate_check(errors, |err| map_err(ValidationError::Video(err)));
            // When video is included, images should be present to be used as thumbnails.
            if images.is_empty() {
                errors.push(map_err(ValidationError::VideoWithoutImages));
            }
        }
    }
}

#[derive(Debug)]
#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]
#[cfg_attr(feature = "uniffi", uniffi(name = "ImageSetValidationError"))]
pub enum ValidationError {
    Images(SliceError),
    ImagesItem {
        index: u32,
        error: image::ValidationError,
    },
    Video(video::ValidationError),
    VideoWithoutImages,
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ValidationError::Images(err) => write!(f, "images {err}"),
            ValidationError::ImagesItem { index, error } => write!(f, "images {index}-th {error}"),
            ValidationError::Video(err) => write!(f, "video {err}"),
            ValidationError::VideoWithoutImages => {
                write!(f, "video requires at least one image as a thumbnail")
            }
        }
    }
}
