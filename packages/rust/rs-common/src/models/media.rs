use std::fmt;

use crate::models::protos_v2::Media;
use crate::models::validate::{self, SliceConfig, SliceError, Validate};
use crate::models::{animated_image, image, video};

impl Validate for Media {
    type Error = ValidationError;

    fn validate_check<E, F>(&self, errors: &mut Vec<E>, map_err: F)
    where
        F: Fn(Self::Error) -> E,
    {
        let Media {
            images,
            videos,
            animated_images,
        } = self;

        validate::slice2(
            images,
            errors,
            |err| map_err(ValidationError::Images(err)),
            |index, error| map_err(ValidationError::ImagesItem { index, error }),
            SliceConfig {
                // At least one image required, even if videos and animated images are included
                min_len: Some(1),
                max_len: Some(10),
            },
            |image, errors, map_err| image.validate_check(errors, map_err),
        );

        validate::slice2(
            videos,
            errors,
            |err| map_err(ValidationError::Videos(err)),
            |index, error| map_err(ValidationError::VideosItem { index, error }),
            SliceConfig {
                // For storage reasons, we probably shouldn't accept more than four videos per media element
                max_len: Some(4),
                ..Default::default()
            },
            |image, errors, map_err| image.validate_check(errors, map_err),
        );

        validate::slice2(
            animated_images,
            errors,
            |err| map_err(ValidationError::AnimatedImages(err)),
            |index, error| map_err(ValidationError::AnimatedImageItem { index, error }),
            SliceConfig {
                // For storage reasons, we probably shouldn't accept more than four animated images per media element
                max_len: Some(4),
                ..Default::default()
            },
            |image, errors, map_err| image.validate_check(errors, map_err),
        );

        if !videos.is_empty() && !animated_images.is_empty() {
            errors.push(map_err(ValidationError::VideoAndAnimatedImage))
        }
    }
}

#[derive(Debug)]
#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]
#[cfg_attr(feature = "uniffi", uniffi(name = "MediaValidationError"))]
pub enum ValidationError {
    Images(SliceError),
    Videos(SliceError),
    AnimatedImages(SliceError),
    ImagesItem {
        index: u32,
        error: image::ValidationError,
    },
    VideosItem {
        index: u32,
        error: video::ValidationError,
    },
    AnimatedImageItem {
        index: u32,
        error: animated_image::ValidationError,
    },
    VideoAndAnimatedImage,
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ValidationError::Images(err) => write!(f, "images {err}"),
            ValidationError::ImagesItem { index, error } => {
                write!(f, "images at index {index}: {error}")
            }
            ValidationError::Videos(err) => write!(f, "videos {err}"),
            ValidationError::VideosItem { index, error } => {
                write!(f, "video at index {index}: {error}")
            }
            ValidationError::AnimatedImages(err) => write!(f, "animated images {err}"),
            ValidationError::AnimatedImageItem { index, error } => {
                write!(f, "animated image at index {index}: {error}")
            }
            ValidationError::VideoAndAnimatedImage => write!(
                f,
                "cannot set both a video and an animated image in one Media message"
            ),
        }
    }
}

#[cfg(test)]
mod tests {
    use prost::Message;

    use crate::models::protos_v2::{Blob, ContentDigest, Image, ImageSet, Media};

    fn image() -> Image {
        Image {
            blob: Some(Blob {
                digest: Some(ContentDigest {
                    r#type: 1,
                    value: vec![7; 32],
                }),
                mime_type: "image/webp".to_owned(),
                size: 123,
            }),
            width: 640,
            height: 480,
        }
    }

    /// Posts published before the introduction of `Media` stored `ImageSet`s in the same field,
    /// so an encoded `ImageSet` must decode as a `Media` without a video.
    #[test]
    fn decodes_legacy_image_set() {
        let legacy = ImageSet {
            images: vec![image(), image()],
        }
        .encode_to_vec();
        assert_eq!(
            Media::decode(&*legacy).unwrap(),
            Media {
                images: vec![image(), image()],
                videos: vec![],
                animated_images: vec![]
            }
        );
    }
}
