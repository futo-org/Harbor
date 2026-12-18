use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        // Remove duplicate follows from the cache, keeping only the latest
        tx.execute_unprepared(
            "DELETE FROM follow
            WHERE event_id NOT IN (
              SELECT MAX(event_id) FROM follow GROUP BY follower, followee
            )",
        )
        .await?;

        // Make index unique
        tx.execute_unprepared(
            "DROP INDEX IF EXISTS follow_follower_followee_idx;
            CREATE UNIQUE INDEX follow_follower_followee_idx ON follow (follower, followee)",
        )
        .await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();
        tx.execute_unprepared(
            "DROP INDEX IF EXISTS follow_follower_followee_idx;
            CREATE INDEX follow_follower_followee_idx ON follow (follower, followee)",
        )
        .await?;
        Ok(())
    }
}
