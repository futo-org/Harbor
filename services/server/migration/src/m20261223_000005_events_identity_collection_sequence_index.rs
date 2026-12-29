use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

const NAME: &str = "events_identity_collection_sequence_idx";

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    // Not in a transaction so the index can be built and dropped concurrently,
    // without blocking writes to `events`.
    fn use_transaction(&self) -> Option<bool> {
        Some(false)
    }

    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let db = manager.get_connection();

        db.execute_unprepared(&format!(
            "CREATE INDEX CONCURRENTLY IF NOT EXISTS {NAME} ON events (identity, collection, sequence DESC)"
        ))
        .await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let db = manager.get_connection();

        db.execute_unprepared(&format!(
            "DROP INDEX CONCURRENTLY IF EXISTS {NAME}"
        ))
        .await?;

        Ok(())
    }
}
