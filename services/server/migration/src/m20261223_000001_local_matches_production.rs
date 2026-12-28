//! Migration to ensure that the local database schema matches that of
//! production. At some point they got out of sync this ensures the are in sync
//! again.

use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

const QUERIES: &[&str] = &[
    "ALTER TABLE content_blob ADD CONSTRAINT \"fk-content_blob-content_id\" FOREIGN KEY (content_id) REFERENCES public.content(id)",
    "ALTER TABLE content_block ADD CONSTRAINT \"fk-content_block-content_id\" FOREIGN KEY (content_id) REFERENCES public.content(id)",
    "ALTER TABLE content_delete ADD CONSTRAINT \"fk-content_delete-content_id\" FOREIGN KEY (content_id) REFERENCES public.content(id)",
    "ALTER TABLE content_follow ADD CONSTRAINT \"fk-content_follow-content_id\" FOREIGN KEY (content_id) REFERENCES public.content(id)",
    "ALTER TABLE content_post ADD CONSTRAINT \"fk-content_post-content_id\" FOREIGN KEY (content_id) REFERENCES public.content(id)",
    "ALTER TABLE content_profile_update ADD CONSTRAINT \"fk-content_profile_update-content_id\" FOREIGN KEY (content_id) REFERENCES public.content(id)",
    "ALTER TABLE content_reaction ADD CONSTRAINT \"fk-content_reaction-content_id\" FOREIGN KEY (content_id) REFERENCES public.content(id)",
];

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        for query in QUERIES {
            if let Err(err) = tx.execute_unprepared(query).await {
                if let DbErr::Exec(err) = &err
                    && let sea_orm::error::RuntimeErr::SqlxError(err) = err
                    && let sea_orm::error::SqlxError::Database(err) = &**err
                    && err.message().ends_with("already exists")
                {
                    // Constraint already exists, skip it.
                    tx.execute_unprepared("ROLLBACK AND CHAIN").await?;
                    continue;
                }

                // Actual error we fail on.
                return Err(err);
            }
            // Commit per constraint.
            tx.execute_unprepared("COMMIT AND CHAIN").await?;
        }

        tx.execute_unprepared("ALTER TABLE content_delete RESET (autovacuum_analyze_scale_factor, autovacuum_analyze_threshold)").await?;

        Ok(())
    }

    async fn down(&self, _: &SchemaManager) -> Result<(), DbErr> {
        // Since this is already on production we don't want to undo this.
        Ok(())
    }
}
