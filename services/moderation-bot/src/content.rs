//! What there is to score in a piece of content.

use polycentric_sdk::proto::{
    Content, ContentDigest, FieldKind, Image, ImageSet, Media, VerificationSchema,
    content::ContentBody, media::Media as MediaVariant,
};
use prost::Message;

/// User-supplied text carried by the content, if any.
pub fn content_text(content: &Content) -> Option<String> {
    match content.content_body.as_ref()? {
        ContentBody::Post(post) => {
            let mut parts = Vec::new();
            if !post.text.is_empty() {
                parts.push(post.text.as_str());
            }
            // Link previews carry user-/site-supplied text worth moderating.
            for link in &post.links {
                for field in [
                    Some(&*link.title),
                    link.description.as_deref(),
                    Some(&*link.url),
                ] {
                    if let Some(field) = field
                        && !field.is_empty()
                    {
                        parts.push(field);
                    }
                }
            }
            Some(parts.join("\n"))
        }
        ContentBody::ProfileUpdate(profile) => {
            let mut parts = Vec::new();
            if let Some(name) = &profile.name {
                parts.push(name.clone());
            }
            if let Some(description) = &profile.description {
                parts.push(description.clone());
            }
            if let Some(alias) = &profile.alias {
                parts.push(alias.clone());
            }
            (!parts.is_empty()).then(|| parts.join("\n"))
        }
        ContentBody::VerificationClaim(claim) => {
            // Claims carry their schema inline, and any client can publish any
            // schema, so its texts are user-supplied too.
            let schema =
                VerificationSchema::decode(claim.schema.as_ref()?.schema_bytes.as_slice()).ok()?;
            let mut parts = vec![schema.name.as_str(), schema.description.as_str()];
            for field_def in &schema.fields {
                parts.push(field_def.description.as_str());
                if field_def.kind() == FieldKind::String
                    && let Some(value) = claim.fields.get(&field_def.key)
                    && let Ok(value) = std::str::from_utf8(value)
                {
                    parts.push(value);
                }
            }
            parts.retain(|part| !part.is_empty());
            (!parts.is_empty()).then(|| parts.join("\n"))
        }
        _ => None,
    }
}

/// The image variant lists carried by the content (images from a post's media, or a
/// claim's images, or a profile's avatar and banner).
///
/// TODO: new function for collecting videos and animated images, to be fed into moderation
fn image_sets(content: &Content) -> Vec<&[Image]> {
    match content.content_body.as_ref() {
        Some(ContentBody::Post(post)) => {
            #[allow(deprecated)] // Continue to collect deprecated images field for moderation
            post.images
                .iter()
                .chain(media_image_sets(&post.media))
                .map(|image_set| &image_set.images[..])
                .collect()
        }
        Some(ContentBody::VerificationClaim(claim)) => {
            #[allow(deprecated)] // Continue to collect deprecated images field for moderation
            claim
                .images
                .iter()
                .chain(media_image_sets(&claim.media))
                .map(|image_set| &image_set.images[..])
                .collect()
        }
        Some(ContentBody::ProfileUpdate(profile)) => profile
            .avatar
            .iter()
            .chain(profile.banner.iter())
            .map(|s| &s.images[..])
            .collect(),
        _ => Vec::new(),
    }
}

fn media_image_sets(media: &[Media]) -> impl Iterator<Item = &ImageSet> {
    media.iter().filter_map(|m| match m.media.as_ref() {
        Some(MediaVariant::ImageSet(image_set)) => Some(image_set),
        _ => None,
    })
}

/// Digest and claimed MIME type of one variant per distinct image in the
/// content. The MIME type is client-supplied (and may be empty), so treat it
/// only as a hint.
pub fn image_blobs(content: &Content) -> Vec<(&ContentDigest, &str)> {
    image_sets(content)
        .into_iter()
        // One variant (size) per image is enough to moderate it.
        // TODO: moderate videos and animated images as well
        .filter_map(|media| media.first())
        .filter_map(|image| image.blob.as_ref())
        .filter_map(|blob| Some((blob.digest.as_ref()?, blob.mime_type.as_str())))
        .collect()
}
