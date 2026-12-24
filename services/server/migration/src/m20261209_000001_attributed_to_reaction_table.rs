use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared(
            "CREATE TABLE IF NOT EXISTS attributed_to_reaction (
                event_id bigint PRIMARY KEY,
                identity text NOT NULL,
                url text NOT NULL,
                emoji text,
                positive boolean NOT NULL
            )",
        )
        .await?;

        tx.execute_unprepared("CREATE UNIQUE INDEX IF NOT EXISTS attributed_to_reaction_url_identity_unique ON attributed_to_reaction (url, identity)")
            .await?;

        tx.execute_unprepared("CREATE INDEX IF NOT EXISTS attributed_to_reaction_url ON attributed_to_reaction USING btree (url)")
            .await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared("DROP TABLE IF EXISTS attributed_to_reaction")
            .await?;

        Ok(())
    }
}
