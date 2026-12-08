use std::fmt;

use prost::Message;

use crate::error::CoreError;
use crate::models::content_body;
use crate::models::protos_v2::Blob;
use crate::models::protos_v2::content::ContentBody::{
    CalendarEvent, Post, ProfileUpdate, VerificationClaim,
};
use crate::models::protos_v2::{Content, Identity, SerializedContent, content::ContentBody};
use crate::models::validate::Validate;

impl Content {
    pub fn as_identity(&self) -> Result<&Identity, CoreError> {
        match &self.content_body {
            Some(ContentBody::Identity(i)) => Ok(i),
            _ => Err(CoreError::InvalidEvent("Content is not an Identity".into())),
        }
    }

    /// Gather all of the blobs referenced by this content.
    pub fn blobs(&self) -> Vec<&Blob> {
        let mut blobs = vec![];

        if let Some(ref body) = self.content_body {
            match body {
                Post(post) => {
                    blobs.extend(post.media.iter().flat_map(|media| {
                        media
                            .images
                            .iter()
                            .filter_map(|image| image.blob.as_ref())
                            .chain(media.videos.iter().filter_map(|video| video.blob.as_ref()))
                            .chain(
                                media
                                    .animated_images
                                    .iter()
                                    .filter_map(|animated_image| animated_image.blob.as_ref()),
                            )
                    }));
                }
                ProfileUpdate(update) => {
                    if let Some(ref avatar) = update.avatar {
                        blobs.extend(avatar.images.iter().filter_map(|image| image.blob.as_ref()));
                    }

                    if let Some(ref banner) = update.banner {
                        blobs.extend(banner.images.iter().filter_map(|image| image.blob.as_ref()));
                    }
                }
                VerificationClaim(claim) => {
                    blobs.extend(claim.media.iter().flat_map(|media| {
                        media
                            .images
                            .iter()
                            .filter_map(|image| image.blob.as_ref())
                            .chain(media.videos.iter().filter_map(|video| video.blob.as_ref()))
                            .chain(
                                media
                                    .animated_images
                                    .iter()
                                    .filter_map(|animated_image| animated_image.blob.as_ref()),
                            )
                    }));
                }
                CalendarEvent(event) => {
                    if let Some(ref image_set) = event.image {
                        blobs.extend(
                            image_set
                                .images
                                .iter()
                                .filter_map(|image| image.blob.as_ref()),
                        );
                    }
                }
                _ => {}
            }
        }

        blobs
    }
}

impl fmt::Debug for SerializedContent {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let SerializedContent { content_bytes } = self;
        let tmp;
        let content: &dyn fmt::Debug = if let Ok(content) = Content::decode(&**content_bytes) {
            tmp = content;
            &tmp
        } else {
            &format_args!("invalid content: {content_bytes:?}")
        };

        f.debug_struct("SerializedContent")
            .field("content", content)
            .finish()
    }
}

impl Validate for Content {
    type Error = ValidationError;

    fn validate_check<E, F>(&self, errors: &mut Vec<E>, map_err: F)
    where
        F: Fn(Self::Error) -> E,
    {
        let Content { content_body } = self;
        if let Some(content_body) = content_body.as_ref() {
            content_body.validate_check(errors, |err| map_err(ValidationError::ContentBody(err)));
        } else {
            errors.push(map_err(ValidationError::ContentBodyMissing));
        }
    }
}

#[derive(Debug)]
#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]
#[cfg_attr(feature = "uniffi", uniffi(name = "ContentValidationError"))]
pub enum ValidationError {
    ContentBody(content_body::ValidationError),
    ContentBodyMissing,
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ValidationError::ContentBody(err) => write!(f, "body {err}"),
            ValidationError::ContentBodyMissing => write!(f, "body is missing"),
        }
    }
}
