use sea_orm::entity::prelude::*;

/// Details of a CSAM media file (image, video, etc.) that should be reported to NCMEC. A single
/// post (which receives a single filed report) may have multiple media files.
#[sea_orm::model]
#[derive(Clone, Debug, PartialEq, Eq, DeriveEntityModel)]
#[sea_orm(table_name = "ncmec_report_media")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub report_digest_type: i32,
    #[sea_orm(primary_key, auto_increment = false)]
    pub report_digest_bytes: Vec<u8>,
    #[sea_orm(primary_key, auto_increment = false)]
    pub media_digest_type: i32,
    #[sea_orm(primary_key, auto_increment = false)]
    pub media_digest_bytes: Vec<u8>,
    pub mime: String,
    #[sea_orm(
        belongs_to,
        from = "(report_digest_type, report_digest_bytes)",
        to = "(digest_type, digest_bytes)",
        on_delete = "Cascade"
    )]
    pub report: HasOne<super::ncmec_report_model::Entity>,
}

impl ActiveModelBehavior for ActiveModel {}
