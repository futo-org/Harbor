use moderation_entity::{ncmec_report_media_model, ncmec_report_model};
use sea_orm::Schema;
use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let schema = Schema::new(manager.get_database_backend());
        if !manager.has_table("ncmec_report").await? {
            manager
                .create_table(schema.create_table_from_entity(ncmec_report_model::Entity))
                .await?;
        }
        // Rust types make it difficult to create the `ncmec_report_image` table as it
        // used to exist, so we create the table under the current `ncmec_report_media` name.
        // Databases from before get the rename from
        // `m20261211_000001_rename_ncmec_report_image_to_media`.
        if !manager.has_table("ncmec_report_media").await? {
            manager
                .create_table(schema.create_table_from_entity(ncmec_report_media_model::Entity))
                .await?;
        }
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .drop_table(
                Table::drop()
                    .if_exists()
                    .table(ncmec_report_media_model::Entity)
                    .to_owned(),
            )
            .await?;
        manager
            .drop_table(
                Table::drop()
                    .if_exists()
                    .table(Alias::new("ncmec_report_image"))
                    .to_owned(),
            )
            .await?;
        manager
            .drop_table(
                Table::drop()
                    .if_exists()
                    .table(ncmec_report_model::Entity)
                    .to_owned(),
            )
            .await
    }
}
