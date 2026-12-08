use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

/// `content_media` has one row per blob referenced by content, the per type
/// tables share its primary key.
const CREATE_TABLES: &str = "
CREATE TABLE IF NOT EXISTS content_media (
    content_id BIGINT NOT NULL,
    -- Number of the blob within the content, starting at 0.
    ordinal SMALLINT NOT NULL,
    digest_type INTEGER NOT NULL,
    digest_bytes BYTEA NOT NULL,
    size BIGINT NOT NULL,
    mime_type TEXT NOT NULL,
    PRIMARY KEY (content_id, ordinal)
);

CREATE TABLE IF NOT EXISTS content_media_image (
    content_id BIGINT NOT NULL,
    ordinal SMALLINT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    PRIMARY KEY (content_id, ordinal),
    CONSTRAINT \"fk-content_media_image-content_media\"
        FOREIGN KEY (content_id, ordinal)
        REFERENCES content_media (content_id, ordinal) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS content_media_video (
    content_id BIGINT NOT NULL,
    ordinal SMALLINT NOT NULL,
    -- NULL until `Video` carries the dimensions.
    width INTEGER,
    height INTEGER,
    duration_ms BIGINT NOT NULL,
    PRIMARY KEY (content_id, ordinal),
    CONSTRAINT \"fk-content_media_video-content_media\"
        FOREIGN KEY (content_id, ordinal)
        REFERENCES content_media (content_id, ordinal) ON DELETE CASCADE
);

-- Videos converted from an animated image.
CREATE TABLE IF NOT EXISTS content_media_animated_gif (
    content_id BIGINT NOT NULL,
    ordinal SMALLINT NOT NULL,
    -- NULL until `Video` carries the dimensions.
    width INTEGER,
    height INTEGER,
    duration_ms BIGINT NOT NULL,
    PRIMARY KEY (content_id, ordinal),
    CONSTRAINT \"fk-content_media_animated_gif-content_media\"
        FOREIGN KEY (content_id, ordinal)
        REFERENCES content_media (content_id, ordinal) ON DELETE CASCADE
);
";

/// `content_image` only ever held images.
const MOVE_IMAGES: &str = "
WITH
numbered AS (
    SELECT *, (ROW_NUMBER() OVER (PARTITION BY content_id) - 1)::SMALLINT AS ordinal
    FROM content_image
),
media AS (
    INSERT INTO content_media (content_id, ordinal, digest_type, digest_bytes, size, mime_type)
    SELECT content_id, ordinal, digest_type, digest_bytes, size, mime_type
    FROM numbered
)
INSERT INTO content_media_image (content_id, ordinal, width, height)
SELECT content_id, ordinal, width, height
FROM numbered;
";

const DROP_OLD_TABLE: &str = "DROP TABLE content_image";

const RESTORE_OLD_TABLE: &str = "
CREATE TABLE IF NOT EXISTS content_image (
    content_id BIGINT NOT NULL,
    digest_type INTEGER NOT NULL,
    digest_bytes BYTEA NOT NULL,
    size BIGINT NOT NULL,
    mime_type TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL
);

INSERT INTO content_image (content_id, digest_type, digest_bytes, size, mime_type, width, height)
SELECT m.content_id, m.digest_type, m.digest_bytes, m.size, m.mime_type, i.width, i.height
FROM content_media m
INNER JOIN content_media_image i USING (content_id, ordinal)
ORDER BY m.content_id, m.ordinal;
";

const DROP_TABLES: &str = "
DROP TABLE IF EXISTS content_media_animated_gif;
DROP TABLE IF EXISTS content_media_video;
DROP TABLE IF EXISTS content_media_image;
DROP TABLE IF EXISTS content_media;
";

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        tx.execute_unprepared(CREATE_TABLES).await?;
        tx.execute_unprepared(MOVE_IMAGES).await?;
        tx.execute_unprepared(DROP_OLD_TABLE).await?;

        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let tx = manager.get_connection();

        // Videos and animated GIFs don't fit the old table and are lost.
        tx.execute_unprepared(RESTORE_OLD_TABLE).await?;
        tx.execute_unprepared(DROP_TABLES).await?;

        Ok(())
    }
}
