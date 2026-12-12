//! Renames `ncmec_report_image` to `ncmec_report_media`

use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

const UP: &str = r#"
ALTER TABLE "ncmec_report_image" RENAME TO "ncmec_report_media";
ALTER TABLE "ncmec_report_media" RENAME COLUMN "image_digest_type" TO "media_digest_type";
ALTER TABLE "ncmec_report_media" RENAME COLUMN "image_digest_bytes" TO "media_digest_bytes";
ALTER TABLE "ncmec_report_media"
    RENAME CONSTRAINT "pk-ncmec_report_image" TO "pk-ncmec_report_media";
ALTER TABLE "ncmec_report_media"
    RENAME CONSTRAINT "fk-ncmec_report_image-report_digest_type-report_digest_bytes"
    TO "fk-ncmec_report_media-report_digest_type-report_digest_bytes";
"#;

const DOWN: &str = r#"
ALTER TABLE "ncmec_report_media"
    RENAME CONSTRAINT "fk-ncmec_report_media-report_digest_type-report_digest_bytes"
    TO "fk-ncmec_report_image-report_digest_type-report_digest_bytes";
ALTER TABLE "ncmec_report_media"
    RENAME CONSTRAINT "pk-ncmec_report_media" TO "pk-ncmec_report_image";
ALTER TABLE "ncmec_report_media" RENAME COLUMN "media_digest_bytes" TO "image_digest_bytes";
ALTER TABLE "ncmec_report_media" RENAME COLUMN "media_digest_type" TO "image_digest_type";
ALTER TABLE "ncmec_report_media" RENAME TO "ncmec_report_image";
"#;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        if manager.has_table("ncmec_report_image").await? {
            manager.get_connection().execute_unprepared(UP).await?;
        }
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        if manager.has_table("ncmec_report_media").await? {
            manager.get_connection().execute_unprepared(DOWN).await?;
        }
        Ok(())
    }
}
