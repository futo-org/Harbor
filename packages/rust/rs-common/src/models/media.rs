use std::fmt;

use crate::models::protos_v2::{Blob, ImageSet, Media, Video, media::Media as Variant};
use crate::models::validate::Validate;
use crate::models::{animated_image_set, blob, image_set, video_set};

pub const MAX_MEDIA_SET_VARIANTS: u32 = 10;

impl Validate for Media {
    type Error = ValidationError;

    fn validate_check<E, F>(&self, errors: &mut Vec<E>, map_err: F)
    where
        F: Fn(Self::Error) -> E,
    {
        match &self.media {
            Some(Variant::Nondescript(blob)) => {
                blob.validate_check(errors, |err| map_err(ValidationError::Nondescript(err)));
            }
            Some(Variant::ImageSet(images)) => {
                images.validate_check(errors, |err| map_err(ValidationError::ImageSet(err)));
            }
            Some(Variant::VideoSet(videos)) => {
                videos.validate_check(errors, |err| map_err(ValidationError::VideoSet(err)));
            }
            Some(Variant::AnimatedImageSet(images)) => {
                images.validate_check(errors, |err| {
                    map_err(ValidationError::AnimatedImageSet(err))
                });
            }
            None => errors.push(map_err(ValidationError::Missing)),
        }
    }
}

impl Media {
    pub(crate) fn collect_blobs<'a>(&'a self, blobs: &mut Vec<&'a Blob>) {
        match &self.media {
            Some(Variant::Nondescript(blob)) => blobs.push(blob),
            Some(Variant::ImageSet(images)) => collect_image_blobs(images, blobs),
            Some(Variant::VideoSet(videos)) => {
                for video in &videos.videos {
                    collect_video_blobs(video, blobs);
                }
            }
            Some(Variant::AnimatedImageSet(images)) => {
                for animated in &images.images {
                    blobs.extend(
                        animated
                            .image
                            .as_ref()
                            .and_then(|image| image.blob.as_ref()),
                    );
                    if let Some(video) = &animated.transcoded {
                        collect_video_blobs(video, blobs);
                    }
                }
            }
            None => {}
        }
    }
}

fn collect_image_blobs<'a>(images: &'a ImageSet, blobs: &mut Vec<&'a Blob>) {
    blobs.extend(images.images.iter().filter_map(|image| image.blob.as_ref()));
}

fn collect_video_blobs<'a>(video: &'a Video, blobs: &mut Vec<&'a Blob>) {
    blobs.extend(video.blob.as_ref());
    if let Some(thumbnails) = &video.thumbnails {
        collect_image_blobs(thumbnails, blobs);
    }
}

#[derive(Debug)]
#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]
#[cfg_attr(feature = "uniffi", uniffi(name = "MediaValidationError"))]
pub enum ValidationError {
    Missing,
    Nondescript(blob::ValidationError),
    ImageSet(image_set::ValidationError),
    VideoSet(video_set::ValidationError),
    AnimatedImageSet(animated_image_set::ValidationError),
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ValidationError::Missing => write!(f, "is missing a media variant"),
            ValidationError::Nondescript(err) => write!(f, "nondescript blob {err}"),
            ValidationError::ImageSet(err) => write!(f, "{err}"),
            ValidationError::VideoSet(err) => write!(f, "{err}"),
            ValidationError::AnimatedImageSet(err) => write!(f, "{err}"),
        }
    }
}
