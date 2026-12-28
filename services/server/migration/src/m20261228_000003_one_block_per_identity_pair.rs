use sea_orm_migration::prelude::*;

const BATCH: u64 = 1000;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        // Delete duplicate blocks, keeping the newest.
        loop {
            let result = tx
                .execute_unprepared(&format!(
                    "DELETE FROM block
                    WHERE event_id IN (
                      SELECT block.event_id
                      FROM block
                      INNER JOIN block AS newer ON block.blocker = newer.blocker
                        AND block.blocked = newer.blocked
                      WHERE block.event_id < newer.event_id
                      LIMIT {BATCH}
                    )"
                ))
                .await?;

            if result.rows_affected() < BATCH {
                break;
            }
        }

        tx.execute_unprepared(
            "CREATE UNIQUE INDEX IF NOT EXISTS block_blocker_blocked_unique ON block (blocker, blocked)",
        )
        .await?;

        tx.execute_unprepared("DROP INDEX IF EXISTS block_blocker_blocked_idx")
            .await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared(
            "CREATE INDEX IF NOT EXISTS block_blocker_blocked_idx ON block (blocker, blocked)",
        )
        .await?;

        tx.execute_unprepared(
            "DROP INDEX IF EXISTS block_blocker_blocked_unique",
        )
        .await?;

        Ok(())
    }
}
