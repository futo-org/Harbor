use std::fmt;

use crate::models::protos_v2::Post;
use crate::models::validate::{self, SliceConfig, SliceError, StringConfig, StringError, Validate};
use crate::models::{attributed_to, event_key, image_set, link, media, post_reply};

const MAX_ATTACHMENTS: u32 = 4;

#[allow(deprecated)] // We want to keep decoding legacy posts with the deprecated `images` field
impl Validate for Post {
    type Error = ValidationError;

    fn validate_check<E, F>(&self, errors: &mut Vec<E>, map_err: F)
    where
        F: Fn(Self::Error) -> E,
    {
        let Post {
            text,
            reply,
            images,
            media,
            quote,
            links,
            labels,
            attributed_to,
        } = self;
        validate::string(
            text,
            errors,
            |err| map_err(ValidationError::Text(err)),
            StringConfig {
                max_len: Some(8000),
                ..Default::default()
            },
        );
        if let Some(reply) = reply {
            reply.validate_check(errors, |err| map_err(ValidationError::Reply(err)));
        }
        validate::slice2(
            images,
            errors,
            |err| map_err(ValidationError::Images(err)),
            |index, error| map_err(ValidationError::ImagesItem { index, error }),
            SliceConfig {
                max_len: Some(MAX_ATTACHMENTS),
                ..Default::default()
            },
            |image_set, errors, map_err| image_set.validate_check(errors, |err| map_err(err)),
        );
        validate::slice2(
            media,
            errors,
            |err| map_err(ValidationError::Media(err)),
            |index, error| map_err(ValidationError::MediaItem { index, error }),
            SliceConfig {
                max_len: Some(MAX_ATTACHMENTS),
                ..Default::default()
            },
            |media, errors, map_err| media.validate_check(errors, map_err),
        );
        if let Some(quote) = quote {
            quote.validate_check(errors, |err| map_err(ValidationError::Quote(err)));
        }
        validate::slice2(
            links,
            errors,
            |err| map_err(ValidationError::Links(err)),
            |index, error| map_err(ValidationError::LinksItem { index, error }),
            SliceConfig {
                max_len: Some(10),
                ..Default::default()
            },
            |link, errors, map_err| link.validate_check(errors, map_err),
        );
        validate::slice2(
            labels,
            errors,
            |err| map_err(ValidationError::Labels(err)),
            |index, error| map_err(ValidationError::LabelsItem { index, error }),
            SliceConfig {
                max_len: Some(10),
                ..Default::default()
            },
            |label, errors, map_err| {
                validate::string(
                    label,
                    errors,
                    map_err,
                    StringConfig {
                        max_len: Some(200),
                        ..Default::default()
                    },
                )
            },
        );
        validate::slice2(
            attributed_to,
            errors,
            |err| map_err(ValidationError::AttributedTo(err)),
            |index, error| map_err(ValidationError::AttributedToItem { index, error }),
            SliceConfig {
                max_len: Some(10),
                ..Default::default()
            },
            |attributed_to, errors, map_err| attributed_to.validate_check(errors, map_err),
        );
    }
}

#[derive(Debug)]
#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]
#[cfg_attr(feature = "uniffi", uniffi(name = "PostValidationError"))]
pub enum ValidationError {
    Text(validate::StringError),
    Reply(post_reply::ValidationError),
    Images(SliceError),
    ImagesItem {
        index: u32,
        error: image_set::ValidationError,
    },
    Media(SliceError),
    MediaItem {
        index: u32,
        error: media::ValidationError,
    },
    Quote(event_key::ValidationError),
    Links(SliceError),
    LinksItem {
        index: u32,
        error: link::ValidationError,
    },
    Labels(SliceError),
    LabelsItem {
        index: u32,
        error: StringError,
    },
    AttributedTo(SliceError),
    AttributedToItem {
        index: u32,
        error: attributed_to::ValidationError,
    },
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ValidationError::Text(err) => write!(f, "text {err}"),
            ValidationError::Reply(err) => write!(f, "reply {err}"),
            ValidationError::Images(err) => write!(f, "images {err}"),
            ValidationError::ImagesItem { index, error } => {
                write!(f, "images {index}-th {error}")
            }
            ValidationError::Media(err) => write!(f, "media {err}"),
            ValidationError::MediaItem { index, error } => {
                write!(f, "media {index}-th {error}")
            }
            ValidationError::Quote(err) => write!(f, "quote {err}"),
            ValidationError::Links(err) => write!(f, "links {err}"),
            ValidationError::LinksItem { index, error } => write!(f, "links {index}-th {error}"),
            ValidationError::Labels(err) => write!(f, "labels {err}"),
            ValidationError::LabelsItem { index, error } => write!(f, "labels {index}-th {error}"),
            ValidationError::AttributedTo(err) => write!(f, "attributed to {err}"),
            ValidationError::AttributedToItem { index, error } => {
                write!(f, "attributed to {index}-th {error}")
            }
        }
    }
}
