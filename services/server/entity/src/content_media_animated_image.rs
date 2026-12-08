use sea_orm::entity::prelude::*;

/// Fields of a `content_media` row for an `AnimatedImage`'s original image.
/// The video it's transcoded to is in `content_media_video`.
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "content_media_animated_image")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub content_id: i64,
    #[sea_orm(primary_key, auto_increment = false)]
    pub ordinal: i16,

    pub width: i32,
    pub height: i32,
}

impl ActiveModelBehavior for ActiveModel {}
