use sea_orm::entity::prelude::*;

/// Video fields of a `content_media` row.
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "content_media_video")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub content_id: i64,
    #[sea_orm(primary_key, auto_increment = false)]
    pub ordinal: i16,

    pub width: i32,
    pub height: i32,
    pub duration_ms: i32,
}

impl ActiveModelBehavior for ActiveModel {}
