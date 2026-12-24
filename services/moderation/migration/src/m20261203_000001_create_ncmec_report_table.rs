use moderation_entity::{ncmec_report_image_model, ncmec_report_model};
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
        if !manager.has_table("ncmec_report_image").await? {
            manager
                .create_table(schema.create_table_from_entity(ncmec_report_image_model::Entity))
                .await?;
        }
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .drop_table(
                Table::drop()
                    .if_exists()
                    .table(ncmec_report_image_model::Entity)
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
