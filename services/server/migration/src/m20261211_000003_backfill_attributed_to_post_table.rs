use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

const FILL_POSTS: &str = "INSERT INTO attributed_to_post (event_id, url)
SELECT DISTINCT events.id, content_post_attributed_url.url
FROM events
INNER JOIN content ON content.digest_type = events.content_digest_type
  AND content.digest_bytes = events.content_digest_bytes
INNER JOIN content_post_attributed_url ON content_post_attributed_url.content_id = content.id
WHERE content_post_attributed_url.url <> ''
  AND NOT EXISTS (
    SELECT TRUE
    FROM content_delete
    WHERE content_delete.event_key_collection = events.collection
      AND content_delete.event_key_identity = events.identity
      AND content_delete.event_key_public_key_type = events.public_key_type
      AND content_delete.event_key_public_key = events.public_key
      AND content_delete.event_key_sequence = events.sequence
  )
ORDER BY events.id";

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let db = manager.get_connection();

        db.execute_unprepared("DELETE FROM attributed_to_post")
            .await?;
        db.execute_unprepared(FILL_POSTS).await?;

        Ok(())
    }

    async fn down(&self, _: &SchemaManager) -> Result<(), DbErr> {
        // Not undoing a data migration.
        Ok(())
    }
}
