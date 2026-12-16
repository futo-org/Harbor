use sea_orm_migration::prelude::*;
use sea_orm_migration::sea_orm::Statement;

#[derive(DeriveMigrationName)]
pub struct Migration;

const BATCH_SIZE: i64 = 1000;

const FILL_POSTS: &str = "WITH inserted AS (
  INSERT INTO attributed_to_post (event_id, url)
  SELECT DISTINCT events.id, content_post_attributed_url.url
  FROM events
  INNER JOIN content ON content.digest_type = events.content_digest_type
    AND content.digest_bytes = events.content_digest_bytes
  INNER JOIN content_post_attributed_url ON content_post_attributed_url.content_id = content.id
  WHERE events.id >= $1
    AND (events.id, content_post_attributed_url.url) > ($1, $2)
    AND content_post_attributed_url.url <> ''
    AND NOT EXISTS (
      SELECT TRUE
      FROM content_delete
      WHERE content_delete.event_key_collection = events.collection
        AND content_delete.event_key_identity = events.identity
        AND content_delete.event_key_public_key_type = events.public_key_type
        AND content_delete.event_key_public_key = events.public_key
        AND content_delete.event_key_sequence = events.sequence
    )
  ORDER BY events.id, content_post_attributed_url.url
  LIMIT $3
  RETURNING event_id, url
)
SELECT event_id, url
FROM inserted
ORDER BY event_id DESC, url DESC
LIMIT 1";

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let db = manager.get_connection();
        let backend = manager.get_database_backend();

        db.execute_unprepared("DELETE FROM attributed_to_post")
            .await?;
        db.execute_unprepared("COMMIT AND CHAIN").await?;

        let mut last_event_id = 0;
        let mut last_url = String::new();
        loop {
            let statement = Statement::from_sql_and_values(
                backend,
                FILL_POSTS,
                [last_event_id.into(), last_url.into(), BATCH_SIZE.into()],
            );
            let Some(row) = db.query_one_raw(statement).await? else {
                break;
            };
            last_event_id = row.try_get_by(0)?;
            last_url = row.try_get_by(1)?;
            db.execute_unprepared("COMMIT AND CHAIN").await?;
        }

        Ok(())
    }

    async fn down(&self, _: &SchemaManager) -> Result<(), DbErr> {
        // Not undoing a data migration.
        Ok(())
    }
}
