use std::fmt;

use crate::models::protos_v2::AnimatedImage;
use crate::models::validate::Validate;
use crate::models::{image, video};

impl Validate for AnimatedImage {
    type Error = ValidationError;

    fn validate_check<E, F>(&self, errors: &mut Vec<E>, map_err: F)
    where
        F: Fn(Self::Error) -> E,
    {
        let AnimatedImage { image, transcoded } = self;

        if let Some(image) = image {
            image.validate_check(errors, |err| map_err(ValidationError::Image(err)));
        } else {
            errors.push(map_err(ValidationError::ImageMissing));
        }
        if let Some(transcoded) = transcoded {
            transcoded.validate_check(errors, |err| map_err(ValidationError::TranscodedVideo(err)));
        }
    }
}

#[derive(Debug)]
#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]
#[cfg_attr(feature = "uniffi", uniffi(name = "AnimatedImageValidationError"))]
pub enum ValidationError {
    Image(image::ValidationError),
    ImageMissing,
    TranscodedVideo(video::ValidationError),
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ValidationError::Image(err) => write!(f, "image {err}"),
            ValidationError::ImageMissing => write!(f, "image is missing"),
            ValidationError::TranscodedVideo(err) => write!(f, "transcoded video {err}"),
        }
    }
}
