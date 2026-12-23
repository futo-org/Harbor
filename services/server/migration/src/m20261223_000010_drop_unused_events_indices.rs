use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

/// Name and columns of the indices on the `events` table to drop.
const INDICES: &[(&str, &str)] = &[
    (
        "events_identity_heads_idx",
        "identity, public_key_type, public_key, collection, sequence",
    ),
    (
        "events_collection_created_at_id_idx",
        "collection, created_at, id",
    ),
    ("events_identity_sequence", "identity, sequence DESC"),
];

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    fn use_transaction(&self) -> Option<bool> {
        Some(false)
    }

    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        for (name, _) in INDICES {
            tx.execute_unprepared(&format!(
                "DROP INDEX CONCURRENTLY IF EXISTS {name}"
            ))
            .await?;
        }

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        for (name, columns) in INDICES {
            tx.execute_unprepared(&format!(
                "CREATE INDEX CONCURRENTLY IF NOT EXISTS {name} ON events ({columns})"
            ))
            .await?;
        }

        Ok(())
    }
}
