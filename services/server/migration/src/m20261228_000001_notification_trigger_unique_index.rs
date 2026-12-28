use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        // Keep the oldest duplicate.
        tx.execute_unprepared(
            "DELETE FROM notification
            USING notification AS older
            WHERE notification.to_identity = older.to_identity
              AND notification.trigger_event_key_collection = older.trigger_event_key_collection
              AND notification.trigger_event_key_identity = older.trigger_event_key_identity
              AND notification.trigger_event_key_public_key_type = older.trigger_event_key_public_key_type
              AND notification.trigger_event_key_public_key = older.trigger_event_key_public_key
              AND notification.trigger_event_key_sequence = older.trigger_event_key_sequence
              AND notification.id > older.id",
        )
        .await?;

        tx.execute_unprepared(
            "CREATE UNIQUE INDEX IF NOT EXISTS notification_to_identity_trigger_unique
            ON notification (
              to_identity,
              trigger_event_key_identity,
              trigger_event_key_collection,
              trigger_event_key_sequence,
              trigger_event_key_public_key_type,
              trigger_event_key_public_key
            )",
        )
        .await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();
        tx.execute_unprepared(
            "DROP INDEX IF EXISTS notification_to_identity_trigger_unique",
        )
        .await?;
        Ok(())
    }
}
