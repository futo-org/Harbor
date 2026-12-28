use sea_orm_migration::prelude::*;
use sea_orm_migration::sea_orm::Statement;

#[derive(DeriveMigrationName)]
pub struct Migration;

const BATCH_SIZE: i64 = 1000;

const FILL_POSTS: &str = "WITH batch AS (
  SELECT events.id AS event_id, content_post.search_data
  FROM events
  INNER JOIN content ON content.digest_type = events.content_digest_type
    AND content.digest_bytes = events.content_digest_bytes
  INNER JOIN content_post ON content_post.content_id = content.id
  WHERE events.id > $1
    AND NOT EXISTS (
      SELECT TRUE
      FROM content_delete
      WHERE content_delete.event_key_collection = events.collection
        AND content_delete.event_key_identity = events.identity
        AND content_delete.event_key_public_key_type = events.public_key_type
        AND content_delete.event_key_public_key = events.public_key
        AND content_delete.event_key_sequence = events.sequence
    )
  ORDER BY events.id ASC
  LIMIT $2
),
inserted AS (
  INSERT INTO post (event_id, search_data)
  SELECT event_id, search_data
  FROM batch
  ON CONFLICT (event_id) DO NOTHING
)
SELECT event_id
FROM batch
ORDER BY event_id DESC
LIMIT 1";

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let db = manager.get_connection();
        let backend = manager.get_database_backend();

        let mut last_event_id: i64 = 0;
        loop {
            let statement = Statement::from_sql_and_values(
                backend,
                FILL_POSTS,
                [last_event_id.into(), BATCH_SIZE.into()],
            );
            let Some(row) = db.query_one_raw(statement).await? else {
                break;
            };
            last_event_id = row.try_get_by(0)?;
            db.execute_unprepared("COMMIT AND CHAIN").await?;
        }

        Ok(())
    }

    async fn down(&self, _: &SchemaManager) -> Result<(), DbErr> {
        // Not undoing a data migration.
        Ok(())
    }
}
