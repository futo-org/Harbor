use sea_orm_migration::prelude::*;

const BATCH: u64 = 1000;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        // Delete duplicate reposts.
        loop {
            let result = tx.execute_unprepared(
                  &format!("WITH
                  to_delete AS (
                    SELECT repost.event_id
                    FROM repost
                    INNER JOIN repost AS newer ON repost.post = newer.post
                      AND repost.identity = newer.identity
                    WHERE repost.event_id < newer.event_id
                    LIMIT {BATCH}
                  ),
                  deleted_repost AS (
                    DELETE FROM repost
                    USING to_delete
                    WHERE repost.event_id = to_delete.event_id
                    RETURNING repost.post
                  )
                  UPDATE interaction_tally SET
                    repost_count = reposts.count
                    -- NOTE: not recalculating the decay count as that's done periodically anyway and it keeps this migration light(er).
                  FROM deleted_repost, (SELECT post, COUNT(*) AS count FROM repost GROUP BY post) AS reposts
                  WHERE interaction_tally.event_id = deleted_repost.post
                    AND interaction_tally.event_id = reposts.post
                    AND interaction_tally.repost_count != reposts.count"),
              )
              .await?;

            if result.rows_affected() < BATCH {
                break;
            }
        }

        tx.execute_unprepared(
              "CREATE UNIQUE INDEX IF NOT EXISTS repost_identity_post_unique ON repost (identity, post)",
          )
          .await?;

        tx.execute_unprepared("DROP INDEX IF EXISTS repost_identity_post")
            .await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared(
              "CREATE INDEX IF NOT EXISTS repost_identity_post ON repost USING btree (identity, post)"
          )
          .await?;

        tx.execute_unprepared(
            "DROP INDEX IF EXISTS repost_identity_post_unique",
        )
        .await?;

        Ok(())
    }
}
