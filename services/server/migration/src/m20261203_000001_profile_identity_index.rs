use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared(
            "WITH
            -- Delete all profiles with duplicates.
            duplicate_profiles AS (
              DELETE FROM profile
              WHERE identity IN (
                SELECT identity FROM profile GROUP BY identity HAVING COUNT(*) >= 2
              )
              RETURNING identity
            )
            -- Insert the latest (not deleted) profiles.
            INSERT INTO profile(event_id, identity, name, search_data)
            SELECT DISTINCT ON (events.identity) -- See ORDER BY.
              events.id, events.identity, content_profile_update.name,
              COALESCE(create_tsvector(content_profile_update.alias), ''::TSVECTOR)
              || COALESCE(create_tsvector(events.identity), ''::TSVECTOR)
              || COALESCE(create_tsvector(content_profile_update.name), ''::TSVECTOR) AS search_data
            FROM events
            INNER JOIN content ON events.content_digest_type = content.digest_type
              AND events.content_digest_bytes = content.digest_bytes
            INNER JOIN content_profile_update ON content.id = content_profile_update.content_id
            -- Exclude deleted events.
            WHERE (events.collection, events.identity, events.public_key_type, events.public_key, events.sequence) NOT IN (
                SELECT event_key_collection, event_key_identity, event_key_public_key_type, event_key_public_key, event_key_sequence
                FROM content_delete
              )
              -- Only for identities that we deleted the profile from.
              AND events.identity IN (SELECT DISTINCT identity FROM duplicate_profiles)
            -- Ordering to ensure we get the latest profile update.
            ORDER BY events.identity, events.sequence DESC, events.id DESC"
        )
        .await?;

        tx.execute_unprepared(
            "CREATE UNIQUE INDEX IF NOT EXISTS profile_identity_unique ON profile (identity)",
        )
        .await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();
        tx.execute_unprepared("DROP INDEX IF EXISTS profile_identity_unique")
            .await?;
        Ok(())
    }
}
