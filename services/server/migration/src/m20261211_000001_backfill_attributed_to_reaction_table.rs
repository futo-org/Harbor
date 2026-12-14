//! Backfill the `attributed_to_reaction` and `attributed_to_reaction_summaries`
//! tables.

use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

const FILL_REACTIONS: &str = "INSERT INTO attributed_to_reaction (event_id, identity, url, emoji, positive)
SELECT id, identity, url, emoji, positive
FROM (
  SELECT DISTINCT ON (content_attributed_to_reaction.url, events.identity)
    events.id,
    events.identity,
    content_attributed_to_reaction.url,
    content_attributed_to_reaction.emoji,
    content_attributed_to_reaction.positive,
    events.collection,
    events.public_key_type,
    events.public_key,
    events.sequence
  FROM events
  INNER JOIN content ON content.digest_type = events.content_digest_type
    AND content.digest_bytes = events.content_digest_bytes
  INNER JOIN content_attributed_to_reaction
    ON content_attributed_to_reaction.content_id = content.id
  ORDER BY content_attributed_to_reaction.url, events.identity, events.id DESC
)
WHERE (collection, identity, public_key_type, public_key, sequence) NOT IN (
  SELECT
    content_delete.event_key_collection,
    content_delete.event_key_identity,
    content_delete.event_key_public_key_type,
    content_delete.event_key_public_key,
    content_delete.event_key_sequence
  FROM content_delete
)
ORDER BY id";

const FILL_SUMMARIES: &str = "INSERT INTO attributed_to_reaction_summaries (url, upvote_count, downvote_count)
SELECT
  url,
  COUNT(*) FILTER (WHERE positive),
  COUNT(*) FILTER (WHERE NOT positive)
FROM attributed_to_reaction
GROUP BY url";

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let db = manager.get_connection();

        // Block the running server's writes: a reaction stored between the
        // DELETE and the INSERT would be inserted twice.
        db.execute_unprepared(
            "LOCK TABLE attributed_to_reaction, attributed_to_reaction_summaries IN EXCLUSIVE MODE",
        )
        .await?;

        db.execute_unprepared("DELETE FROM attributed_to_reaction")
            .await?;
        db.execute_unprepared(FILL_REACTIONS).await?;

        db.execute_unprepared("DELETE FROM attributed_to_reaction_summaries")
            .await?;
        db.execute_unprepared(FILL_SUMMARIES).await?;

        Ok(())
    }

    async fn down(&self, _: &SchemaManager) -> Result<(), DbErr> {
        // Not undoing a data migration.
        Ok(())
    }
}
