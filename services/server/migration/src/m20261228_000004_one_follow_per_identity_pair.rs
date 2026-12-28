use sea_orm_migration::prelude::*;

const BATCH: u64 = 1000;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        // Delete duplicate follows, keeping the newest.
        loop {
            let result = tx
                .execute_unprepared(&format!(
                    "DELETE FROM follow
                    WHERE event_id IN (
                      SELECT follow.event_id
                      FROM follow
                      INNER JOIN follow AS newer ON follow.follower = newer.follower
                        AND follow.followee = newer.followee
                      WHERE follow.event_id < newer.event_id
                      LIMIT {BATCH}
                    )"
                ))
                .await?;

            if result.rows_affected() < BATCH {
                break;
            }
        }

        tx.execute_unprepared(
            "CREATE UNIQUE INDEX IF NOT EXISTS follow_follower_followee_unique ON follow (follower, followee)",
        )
        .await?;

        tx.execute_unprepared(
            "DROP INDEX IF EXISTS follow_follower_followee_idx",
        )
        .await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared(
            "CREATE INDEX IF NOT EXISTS follow_follower_followee_idx ON follow (follower, followee)",
        )
        .await?;

        tx.execute_unprepared(
            "DROP INDEX IF EXISTS follow_follower_followee_unique",
        )
        .await?;

        Ok(())
    }
}
