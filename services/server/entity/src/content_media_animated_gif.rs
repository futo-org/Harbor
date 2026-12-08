use sea_orm::entity::prelude::*;

/// Fields of a `content_media` row for a video converted from an animated
/// image (`OriginalMediaType::AnimatedImage`).
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "content_media_animated_gif")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub content_id: i64,
    #[sea_orm(primary_key, auto_increment = false)]
    pub ordinal: i16,

    // `None` until `Video` carries the dimensions.
    pub width: Option<i32>,
    pub height: Option<i32>,

    pub duration_ms: i64,
}

impl ActiveModelBehavior for ActiveModel {}
