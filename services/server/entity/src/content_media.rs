use sea_orm::entity::prelude::*;

/// One row per blob referenced by content, unreferenced blobs are pruned.
/// `content_media_{image,video,animated_image}` share its primary key.
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "content_media")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub content_id: i64,
    #[sea_orm(belongs_to, from = "content_id", to = "id")]
    pub parent: HasOne<super::content::Entity>,

    /// Number of the blob within the content, starting at 0.
    #[sea_orm(primary_key, auto_increment = false)]
    pub ordinal: i16,

    pub digest_type: i32,
    pub digest_bytes: Vec<u8>,
    pub size: i64,
    pub mime_type: String,
}

impl ActiveModelBehavior for ActiveModel {}
