use std::fmt;

use crate::models::image_set;
use crate::models::protos_v2::Link;
use crate::models::validate::{self, StringConfig, StringError, Validate};

impl Validate for Link {
    type Error = ValidationError;

    fn validate_check<E, F>(&self, errors: &mut Vec<E>, map_err: F)
    where
        F: Fn(Self::Error) -> E,
    {
        let Link {
            title,
            description,
            image,
            url,
            thumbnails,
        } = self;
        validate::string(
            title,
            errors,
            |err| map_err(ValidationError::Title(err)),
            StringConfig {
                max_len: Some(1000),
                ..Default::default()
            },
        );
        if let Some(description) = description.as_deref() {
            validate::string(
                description,
                errors,
                |err| map_err(ValidationError::Description(err)),
                StringConfig {
                    max_len: Some(2000),
                    ..Default::default()
                },
            );
        }
        if let Some(image) = image.as_deref() {
            validate::string(
                image,
                errors,
                |err| map_err(ValidationError::Image(err)),
                StringConfig {
                    max_len: Some(1000),
                    ..Default::default()
                },
            );
        }
        validate::url(url, errors, |err| map_err(ValidationError::Url(err)));
        if let Some(thumbnails) = thumbnails {
            thumbnails.validate_check(errors, |err| map_err(ValidationError::Thumbnails(err)));
        }
    }
}

#[derive(Debug)]
#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]
#[cfg_attr(feature = "uniffi", uniffi(name = "LinkValidationError"))]
pub enum ValidationError {
    Title(StringError),
    Description(StringError),
    Image(StringError),
    Url(StringError),
    Thumbnails(image_set::ValidationError),
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ValidationError::Title(err) => write!(f, "title {err}"),
            ValidationError::Description(err) => write!(f, "description {err}"),
            ValidationError::Image(err) => write!(f, "image {err}"),
            ValidationError::Url(err) => write!(f, "url {err}"),
            ValidationError::Thumbnails(err) => write!(f, "thumbnails {err}"),
        }
    }
}
