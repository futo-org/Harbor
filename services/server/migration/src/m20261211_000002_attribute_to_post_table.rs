use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared(
            "CREATE TABLE IF NOT EXISTS attributed_to_post (
                event_id bigint NOT NULL,
                url text NOT NULL,

                PRIMARY KEY (event_id, url)
            )",
        )
        .await?;

        tx.execute_unprepared(
            "CREATE INDEX IF NOT EXISTS attributed_to_post_url ON attributed_to_post (url)",
        )
        .await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared("DROP TABLE IF EXISTS attributed_to_post")
            .await?;

        Ok(())
    }
}
