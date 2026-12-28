use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared(
            "CREATE TABLE IF NOT EXISTS post (
                event_id bigint PRIMARY KEY,
                search_data tsvector NOT NULL
            )",
        )
        .await?;

        tx.execute_unprepared(
            "CREATE INDEX IF NOT EXISTS post_search_data ON post USING gin (search_data)",
        )
        .await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared("DROP TABLE IF EXISTS post").await?;

        Ok(())
    }
}
