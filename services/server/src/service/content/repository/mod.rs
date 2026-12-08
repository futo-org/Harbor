//! Repository for persisting content into its normalized child tables.
//! `Mutation::save_content_child` dispatches each `ContentBody` variant
//! to its own submodule, which owns that table's insert logic.

use std::time::Duration;

use entity::{
    blob_index, content, content_blob, content_delete, content_media,
    content_media_animated_image, content_media_image, content_media_video,
    event,
};
use polycentric_common::models::protos_v2::{
    AnimatedImage, AnimatedImageSet, Blob, ContentDigest, Image, ImageSet,
    Media, Video, VideoSet, media::Media as MediaVariant,
};
use sea_orm::entity::prelude::DateTimeWithTimeZone;
use sea_orm::sea_query::extension::postgres::PgExpr;
use sea_orm::sea_query::{
    CommonTableExpression, DeleteStatement, DynIden, Expr, ExprTrait, Func,
    InsertStatement, SelectStatement, SubQueryStatement, Value, ValueType,
    WithClause,
};
use sea_orm::{ColumnTrait, DbErr, EntityTrait};
use tonic::Status;

use crate::db::{Connection, interval};
use crate::service::proto::{EventKey, PublicKey, content::ContentBody};

mod attributed_to_reaction;
mod block;
mod calendar_event;
mod calendar_event_rsvp;
mod delete;
mod follow;
mod identity;
mod labels;
mod post;
mod profile_update;
mod reaction;
mod report;
mod repost;
mod verification_claim;
mod verification_target;
mod verification_verify;

pub struct Mutation;

impl Mutation {
    /// Returns a query to store the content body.
    ///
    /// Expects the content id and event identity to be passed as (table,
    /// column) references.
    pub fn save_content_body_query(
        with: &mut WithClause,
        content_body: ContentBody,
        content_id: (DynIden, DynIden),
        event_identity: (DynIden, DynIden),
    ) -> Result<Option<SubQueryStatement>, Status> {
        Ok(Some(match content_body {
            ContentBody::Post(post) => post::add_query(with, post, content_id).map_err(|err| {
                tracing::error!(error = %err, "failed to create query to store post content");
                Status::internal("internal server error")
            })?.into(),
            ContentBody::Delete(delete) => delete::add_query(delete, content_id)?.into(),
            ContentBody::Follow(follow) => follow::add_query(follow, content_id).map_err(|err| {
                tracing::error!(error = %err, "failed to create query to store follow content");
                Status::internal("internal server error")
            })?.into(),
            ContentBody::Block(block) => block::add_query(block, content_id).map_err(|err| {
                tracing::error!(error = %err, "failed to create query to store block content");
                Status::internal("internal server error")
            })?.into(),
            ContentBody::Reaction(reaction) => reaction::add_query(reaction, content_id)?.into(),
            ContentBody::AttributedToReaction(reaction) => attributed_to_reaction::add_query(reaction, content_id)?.into(),
            ContentBody::ProfileUpdate(update) => profile_update::add_query(with, update, content_id)?.into(),
            ContentBody::Identity(identity) => identity::add_query(identity, content_id, event_identity)?.into(),
            ContentBody::Repost(repost) => return repost::add_query(repost, content_id).map(|q| q.map(Into::into)),
            ContentBody::Report(report) => report::add_query(report, content_id)?.into(),
            ContentBody::Labels(labels) => return labels::add_query(with, labels, content_id).map(|q| q.map(Into::into)),
            ContentBody::VerificationClaim(claim) => verification_claim::add_query(with, claim, content_id)?.into(),
            ContentBody::VerificationTarget(target) => return verification_target::add_query(with, target, content_id).map(|q| q.map(Into::into)),
            ContentBody::VerificationVerify(verify) => verification_verify::add_query(verify, content_id)?.into(),
            ContentBody::CalendarEvent(event) => calendar_event::add_query(with, event, content_id)?.into(),
            ContentBody::CalendarEventRsvp(rsvp) => calendar_event_rsvp::add_query(rsvp, content_id)?.into(),
        }))
    }

    /// Removes all blobs with a key in `keys` from the index.
    pub(crate) async fn remove_blobs<C: Connection>(
        db: &mut C,
        to_remove: Vec<(String, ContentDigest)>,
    ) -> Result<(), DbErr> {
        let mut keys = Vec::with_capacity(to_remove.len());
        let mut digest_types = Vec::with_capacity(to_remove.len());
        let mut digest_values = Vec::with_capacity(to_remove.len());
        for (key, ContentDigest { r#type, value }) in to_remove {
            keys.push(key);
            digest_types.push(Value::from(r#type));
            digest_values.push(Value::from(value));
        }

        let mut delete_from_index = DeleteStatement::new();
        delete_from_index.from_table(blob_index::Entity).and_where(
            Expr::col(blob_index::Column::Key.as_column_ref()).eq_any(keys),
        );

        let mut delete_from_content = DeleteStatement::new();
        delete_from_content
            .from_table(content_blob::Entity)
            .and_where(
                Expr::tuple([
                    Expr::col(content_blob::Column::DigestType.as_column_ref()),
                    Expr::col(
                        content_blob::Column::DigestBytes.as_column_ref(),
                    ),
                ])
                .in_subquery({
                    let mut q = SelectStatement::new();
                    q.expr(Func::cust("UNNEST").arg(Value::Array(
                        <i32 as ValueType>::array_type(),
                        Some(Box::new(digest_types)),
                    )))
                    .expr(Func::cust("UNNEST").arg(
                        Value::Array(
                            <Vec<u8> as ValueType>::array_type(),
                            Some(Box::new(digest_values)),
                        ),
                    ));
                    q
                }),
            );

        let mut with = WithClause::new();
        let mut cte = CommonTableExpression::new();
        cte.table_name("delete_from_content_blob")
            .query(delete_from_content);
        with.cte(cte);
        let query = delete_from_index.with(with);

        db.execute(&query).await?;
        Ok(())
    }

    /// Adds queries to `with` to store `image_sets` and `media` in the
    /// `content_media` tables. Call at most once per content, it assigns the
    /// ordinals.
    fn store_media(
        with: &mut WithClause,
        image_sets: impl IntoIterator<Item = ImageSet>,
        media: impl IntoIterator<Item = Media>,
        content_id: (DynIden, DynIden),
    ) -> Result<(), DbErr> {
        let mut content_media = ContentMedia::default();
        for image_set in image_sets {
            content_media.add_image_set(image_set);
        }
        for media in media {
            content_media.add_media(media);
        }
        content_media.add_queries(with, content_id)
    }

    /// Same as [`Mutation::store_media`], for content with only image sets.
    fn store_image_sets(
        with: &mut WithClause,
        image_sets: impl IntoIterator<Item = ImageSet>,
        content_id: (DynIden, DynIden),
    ) -> Result<(), DbErr> {
        Self::store_media(with, image_sets, [], content_id)
    }
}

/// Blobs referenced by a piece of content, as columns of the `content_media`
/// tables. Media without a blob or digest is skipped, validation rejects it.
#[derive(Default)]
struct ContentMedia {
    // `content_media`, a blob's ordinal is its index.
    digest_types: Vec<i32>,
    digest_bytes: Vec<Vec<u8>>,
    sizes: Vec<i64>,
    mime_types: Vec<String>,
    // `content_media_image`.
    image_ordinals: Vec<i16>,
    image_widths: Vec<i32>,
    image_heights: Vec<i32>,
    // `content_media_video`.
    video_ordinals: Vec<i16>,
    video_widths: Vec<i32>,
    video_heights: Vec<i32>,
    video_durations: Vec<i32>,
    // `content_media_animated_image`.
    animated_image_ordinals: Vec<i16>,
    animated_image_widths: Vec<i32>,
    animated_image_heights: Vec<i32>,
}

impl ContentMedia {
    fn add_media(&mut self, media: Media) {
        match media.media {
            Some(MediaVariant::ImageSet(image_set)) => {
                self.add_image_set(image_set)
            }
            Some(MediaVariant::VideoSet(VideoSet { videos })) => {
                for video in videos {
                    self.add_video(video);
                }
            }
            Some(MediaVariant::AnimatedImageSet(AnimatedImageSet {
                images,
            })) => {
                for animated_image in images {
                    self.add_animated_image(animated_image);
                }
            }
            None => {}
        }
    }

    fn add_image_set(&mut self, image_set: ImageSet) {
        let ImageSet { images } = image_set;
        for image in images {
            #[rustfmt::skip]
            let Image { blob, width, height } = image;
            if let Some(ordinal) = self.add_blob(blob) {
                self.image_ordinals.push(ordinal);
                self.image_widths.push(width);
                self.image_heights.push(height);
            }
        }
    }

    /// Adds the video and its thumbnails.
    fn add_video(&mut self, video: Video) {
        #[rustfmt::skip]
        let Video { blob, thumbnails, duration_ms, width, height } = video;
        if let Some(ordinal) = self.add_blob(blob) {
            self.video_ordinals.push(ordinal);
            self.video_widths.push(width);
            self.video_heights.push(height);
            self.video_durations.push(duration_ms);
        }
        if let Some(thumbnails) = thumbnails {
            self.add_image_set(thumbnails);
        }
    }

    /// Adds the animated image and the video it's transcoded to.
    fn add_animated_image(&mut self, animated_image: AnimatedImage) {
        let AnimatedImage { image, transcoded } = animated_image;
        if let Some(Image {
            blob,
            width,
            height,
        }) = image
            && let Some(ordinal) = self.add_blob(blob)
        {
            self.animated_image_ordinals.push(ordinal);
            self.animated_image_widths.push(width);
            self.animated_image_heights.push(height);
        }
        if let Some(transcoded) = transcoded {
            self.add_video(transcoded);
        }
    }

    /// Returns the blob's ordinal.
    fn add_blob(&mut self, blob: Option<Blob>) -> Option<i16> {
        #[rustfmt::skip]
        let Blob { digest, mime_type, size } = blob?;
        let ContentDigest { r#type, value } = digest?;
        let ordinal = self.digest_types.len().try_into().ok()?;
        self.digest_types.push(r#type);
        self.digest_bytes.push(value);
        self.sizes.push(size);
        self.mime_types.push(mime_type);
        Some(ordinal)
    }

    fn add_queries(
        self,
        with: &mut WithClause,
        content_id: (DynIden, DynIden),
    ) -> Result<(), DbErr> {
        if self.digest_types.is_empty() {
            return Ok(());
        }

        let ordinals = (0..self.digest_types.len() as i16).collect::<Vec<_>>();
        let insert_media = Self::insert_query(
            content_media::Entity,
            [
                content_media::Column::ContentId,
                content_media::Column::Ordinal,
                content_media::Column::DigestType,
                content_media::Column::DigestBytes,
                content_media::Column::Size,
                content_media::Column::MimeType,
            ],
            &content_id,
            [
                unnest(ordinals),
                unnest(self.digest_types),
                unnest(self.digest_bytes),
                unnest(self.sizes),
                unnest(self.mime_types),
            ],
        )?;
        add_cte(with, "store_content_media", insert_media);

        if !self.image_ordinals.is_empty() {
            let insert_images = Self::insert_query(
                content_media_image::Entity,
                [
                    content_media_image::Column::ContentId,
                    content_media_image::Column::Ordinal,
                    content_media_image::Column::Width,
                    content_media_image::Column::Height,
                ],
                &content_id,
                [
                    unnest(self.image_ordinals),
                    unnest(self.image_widths),
                    unnest(self.image_heights),
                ],
            )?;
            add_cte(with, "store_content_media_image", insert_images);
        }

        if !self.video_ordinals.is_empty() {
            let insert_videos = Self::insert_query(
                content_media_video::Entity,
                [
                    content_media_video::Column::ContentId,
                    content_media_video::Column::Ordinal,
                    content_media_video::Column::Width,
                    content_media_video::Column::Height,
                    content_media_video::Column::DurationMs,
                ],
                &content_id,
                [
                    unnest(self.video_ordinals),
                    unnest(self.video_widths),
                    unnest(self.video_heights),
                    unnest(self.video_durations),
                ],
            )?;
            add_cte(with, "store_content_media_video", insert_videos);
        }

        if !self.animated_image_ordinals.is_empty() {
            let insert_animated_images = Self::insert_query(
                content_media_animated_image::Entity,
                [
                    content_media_animated_image::Column::ContentId,
                    content_media_animated_image::Column::Ordinal,
                    content_media_animated_image::Column::Width,
                    content_media_animated_image::Column::Height,
                ],
                &content_id,
                [
                    unnest(self.animated_image_ordinals),
                    unnest(self.animated_image_widths),
                    unnest(self.animated_image_heights),
                ],
            )?;
            add_cte(
                with,
                "store_content_media_animated_image",
                insert_animated_images,
            );
        }

        Ok(())
    }

    /// Inserts one row per array element of `values`. The first of `columns`
    /// is the content id.
    fn insert_query<T, C, const N: usize, const M: usize>(
        table: T,
        columns: [C; N],
        content_id: &(DynIden, DynIden),
        values: [Expr; M],
    ) -> Result<InsertStatement, DbErr>
    where
        T: EntityTrait,
        C: ColumnTrait,
    {
        let mut select = SelectStatement::new();
        select
            .from(content_id.0.clone())
            .expr(Expr::col(content_id.clone()));
        for value in values {
            select.expr(value);
        }

        let mut query = InsertStatement::new();
        query
            .into_table(table)
            .columns(columns)
            .select_from(select)
            .map_err(|err| {
                DbErr::Custom(format!("incorrect amount of values: {err}"))
            })?;
        Ok(query)
    }
}

/// One UNNEST per column, as SeaORM doesn't support a multi-array UNNEST.
fn unnest<V>(values: V) -> Expr
where
    V: Into<Expr>,
{
    Expr::cust_with_expr("UNNEST($1)", values)
}

fn add_cte(with: &mut WithClause, name: &'static str, query: InsertStatement) {
    let mut cte = CommonTableExpression::new();
    cte.table_name(name).query(query);
    with.cte(cte);
}

pub struct Query;

impl Query {
    /// Returns the keys of blobs that are not used.
    #[allow(unused)] // TODO(Thomas): remove.
    pub(crate) async fn list_unused_blobs<C: Connection>(
        db: &mut C,
        grace_period: Duration,
    ) -> Result<Vec<(String, ContentDigest)>, DbErr> {
        let mut live_blobs = SelectStatement::new();
        live_blobs
            .expr(Expr::col(content_media::Column::DigestType.as_column_ref()))
            .expr(Expr::col(
                content_media::Column::DigestBytes.as_column_ref(),
            ))
            .from(content_media::Entity)
            .inner_join(
                content::Entity,
                Expr::col(content::Column::Id.as_column_ref()).eq(Expr::col(
                    content_media::Column::ContentId.as_column_ref(),
                )),
            )
            .inner_join(
                event::Entity,
                Expr::col(event::Column::ContentDigestType.as_column_ref())
                    .eq(Expr::col(content::Column::DigestType.as_column_ref()))
                    .and(
                        Expr::col(
                            event::Column::ContentDigestBytes.as_column_ref(),
                        )
                        .eq(Expr::col(
                            content::Column::DigestBytes.as_column_ref(),
                        )),
                    ),
            )
            // Event is not deleted.
            .left_join(
                content_delete::Entity,
                Expr::col(event::Column::Collection.as_column_ref())
                    .eq(Expr::col(
                        content_delete::Column::EventKeyCollection
                            .as_column_ref(),
                    ))
                    .and(
                        Expr::col(event::Column::Identity.as_column_ref()).eq(
                            Expr::col(
                                content_delete::Column::EventKeyIdentity
                                    .as_column_ref(),
                            ),
                        ),
                    )
                    .and(
                        Expr::col(event::Column::PublicKeyType.as_column_ref())
                            .eq(Expr::col(
                                content_delete::Column::EventKeyPublicKeyType
                                    .as_column_ref(),
                            )),
                    )
                    .and(
                        Expr::col(event::Column::PublicKey.as_column_ref()).eq(
                            Expr::col(
                                content_delete::Column::EventKeyPublicKey
                                    .as_column_ref(),
                            ),
                        ),
                    )
                    .and(
                        Expr::col(event::Column::Sequence.as_column_ref()).eq(
                            Expr::col(
                                content_delete::Column::EventKeySequence
                                    .as_column_ref(),
                            ),
                        ),
                    ),
            )
            .and_where(Expr::col(content_delete::Entity).is_null());

        let mut query = SelectStatement::new();
        query
            .expr(Expr::col(blob_index::Column::Key.as_column_ref()))
            .expr(Expr::col(blob_index::Column::DigestType.as_column_ref()))
            .expr(Expr::col(blob_index::Column::DigestValue.as_column_ref()))
            .from(blob_index::Entity)
            .and_where(
                Expr::col(blob_index::Column::LastModified)
                    .lte(Expr::current_timestamp().sub(interval(grace_period))),
            )
            .and_where(
                Expr::tuple([
                    Expr::col(blob_index::Column::DigestType.as_column_ref()),
                    Expr::col(blob_index::Column::DigestValue.as_column_ref()),
                ])
                .not_in_subquery(live_blobs),
            );

        db.query_all(&query)
            .await?
            .into_iter()
            .map(|row| {
                Ok((
                    row.try_get_by(0)?,
                    ContentDigest {
                        r#type: row.try_get_by(1)?,
                        value: row.try_get_by(2)?,
                    },
                ))
            })
            .collect()
    }

    /// Returns the timestamp of the latest last modified timestamp.
    pub(crate) async fn blob_recent_modified<C: Connection>(
        db: &mut C,
    ) -> Result<Option<DateTimeWithTimeZone>, DbErr> {
        let mut query = SelectStatement::new();
        query
            .expr(
                Expr::col(blob_index::Column::LastModified.as_column_ref())
                    .max(),
            )
            .from(blob_index::Entity);
        match db.query_one(&query).await? {
            Some(row) => Ok(row.try_get_by(0)?),
            None => Ok(None),
        }
    }
}

/// The five denormalized `EventKey` columns shared by several tables.
#[cfg_attr(test, derive(Debug))]
pub struct EventKeyParts {
    pub collection: i16,
    pub identity: String,
    pub public_key_type: i16,
    pub public_key: Vec<u8>,
    pub sequence: i64,
}

/// Split an `EventKey` and its signer into denormalized parts, erroring
/// if either is absent. `subject` names the content type for the message.
pub fn split_event_key(
    key: Option<EventKey>,
    subject: &str,
) -> Result<EventKeyParts, Status> {
    let key = key.ok_or_else(|| {
        Status::invalid_argument(format!("{subject} missing event_key"))
    })?;
    let signed_by = key.signed_by.ok_or_else(|| {
        Status::invalid_argument(format!(
            "{subject} event_key missing signed_by"
        ))
    })?;
    Ok(EventKeyParts {
        collection: key.collection as i16,
        identity: key.identity,
        public_key_type: signed_by.key_type as i16,
        public_key: signed_by.key,
        sequence: key.sequence as i64,
    })
}

/// Deconstructed [`EventKey`].
pub struct DeconstructedEventKey {
    collection: Option<i32>,
    identity: Option<String>,
    public_key_type: Option<i32>,
    public_key: Option<Vec<u8>>,
    sequence: Option<u64>,
}

/// Deconstruct an optional `EventKey` into its fields (all optional).
/// Use [`split_event_key`] if the key is required.
fn deconstruct_event_key(event_key: Option<EventKey>) -> DeconstructedEventKey {
    if let Some(EventKey {
        collection,
        identity,
        signed_by,
        sequence,
    }) = event_key
    {
        let (key_type, key) =
            if let Some(PublicKey { key_type, key }) = signed_by {
                (Some(key_type), Some(key))
            } else {
                (None, None)
            };
        DeconstructedEventKey {
            collection: Some(collection),
            identity: Some(identity),
            public_key_type: key_type,
            public_key: key,
            sequence: Some(sequence),
        }
    } else {
        DeconstructedEventKey {
            collection: None,
            identity: None,
            public_key_type: None,
            public_key: None,
            sequence: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::service::proto::PublicKey;
    use tonic::Code;

    fn event_key() -> EventKey {
        EventKey {
            collection: 8,
            identity: "alice".to_string(),
            signed_by: Some(PublicKey {
                key_type: 1,
                key: vec![0xAB, 0xCD],
            }),
            sequence: 7,
        }
    }

    #[test]
    fn split_event_key_extracts_parts() {
        let parts = split_event_key(Some(event_key()), "subject").unwrap();
        assert_eq!(parts.collection, 8);
        assert_eq!(parts.identity, "alice");
        assert_eq!(parts.public_key_type, 1);
        assert_eq!(parts.public_key, vec![0xAB, 0xCD]);
        assert_eq!(parts.sequence, 7);
    }

    #[test]
    fn split_event_key_rejects_missing_key() {
        let err = split_event_key(None, "delete content").unwrap_err();
        assert_eq!(err.code(), Code::InvalidArgument);
        assert!(err.message().contains("missing event_key"));
    }

    #[test]
    fn split_event_key_rejects_missing_signer() {
        let mut key = event_key();
        key.signed_by = None;
        let err = split_event_key(Some(key), "delete content").unwrap_err();
        assert_eq!(err.code(), Code::InvalidArgument);
        assert!(err.message().contains("missing signed_by"));
    }
}
