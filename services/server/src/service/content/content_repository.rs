use std::collections::HashSet;

use ::entity::{blob_index, content, content_blob};
use chrono::Utc;
use polycentric_common::models::protos_v2::{ContentDigest, ContentDigestType};
use prost::Message;
use sea_orm::ActiveValue::{NotSet, Set};
use sea_orm::sea_query::{Expr, InsertStatement, OnConflict};
use sea_orm::*;
use sha2::{Digest, Sha256};

use crate::db::{Connection, DbTx};
use crate::service::proto::Blob;

pub struct Query;

impl Query {
    /// Look up a blob row by its body digest. `None` if not tracked.
    #[tracing::instrument(skip_all)]
    pub async fn find_blob_by_digest<C: Connection>(
        db: &mut C,
        digest_type: i16,
        digest_bytes: &[u8],
    ) -> Result<Option<content_blob::Model>, DbErr> {
        content_blob::Entity::find()
            .filter(content_blob::Column::DigestType.eq(digest_type))
            .filter(content_blob::Column::DigestBytes.eq(digest_bytes))
            .one(db)
            .await
    }

    /// Search the database for blobs matching the provided digests
    /// and return a set of the digests that were found.
    #[tracing::instrument(skip_all)]
    pub async fn find_digests_in_db<C: Connection>(
        db: &mut C,
        digests: &Vec<&ContentDigest>,
    ) -> Result<HashSet<ContentDigest>, DbErr> {
        if digests.is_empty() {
            return Ok(HashSet::new());
        }

        let digest_tuples = digests
            .iter()
            .map(|digest| (digest.r#type, digest.value.clone()))
            .collect::<Vec<_>>();

        let present = content_blob::Entity::find()
            .filter(
                Expr::tuple([
                    Expr::col(content_blob::Column::DigestType),
                    Expr::col(content_blob::Column::DigestBytes),
                ])
                .in_tuples(digest_tuples),
            )
            .all(db)
            .await?
            .into_iter()
            .map(|row| ContentDigest {
                r#type: row.digest_type as i32,
                value: row.digest_bytes,
            })
            .collect::<HashSet<_>>();

        Ok(present)
    }

    /// Returns the amount of `blobs` that are not in the local blob index.
    #[tracing::instrument(skip_all)]
    pub(crate) async fn count_missing_blob_index<C: Connection>(
        db: &mut C,
        blobs: Vec<blob_index::ActiveModel>,
    ) -> Result<u64, DbErr> {
        let mut missing: HashSet<String> =
            blobs.into_iter().map(|blob| blob.key.unwrap()).collect();
        let present: Vec<String> = blob_index::Entity::find()
            .select_only()
            .column(blob_index::Column::Key)
            .filter(blob_index::Column::Key.is_in(missing.iter().cloned()))
            .into_tuple()
            .all(db)
            .await?;
        for key in &present {
            missing.remove(key);
        }
        Ok(missing.len() as u64)
    }
}

pub struct Mutation;

impl Mutation {
    #[tracing::instrument(skip_all)]
    async fn add_content<C: Connection>(
        db: &mut C,
        serialized_bytes: &[u8],
        digest: &ContentDigest,
    ) -> Result<Option<i64>, DbErr> {
        let query = Mutation::add_content_query(serialized_bytes, digest);
        let row = db.query_one(&query).await?;
        match row {
            Some(row) => Ok(Some(i64::try_get_by(&row, 0)?)),
            None => Ok(None),
        }
    }

    /// Returns a query to store the event content, returns the id.
    pub fn add_content_query(
        serialized_bytes: &[u8],
        digest: &ContentDigest,
    ) -> InsertStatement {
        let content_row = content::ActiveModel {
            id: NotSet,
            digest_type: Set(digest.r#type),
            digest_bytes: Set(digest.value.clone()),
            serialized_bytes: Set(serialized_bytes.into()),
            synced_at: Set(Utc::now().fixed_offset()),
        };
        let mut query = content::Entity::insert(content_row)
            .on_conflict({
                let mut c = OnConflict::columns([
                    content::Column::DigestType,
                    content::Column::DigestBytes,
                ]);
                c.do_nothing();
                c
            })
            .into_query();
        query.returning_col(content::Column::Id);
        query
    }

    /// Returns true if the blob is stored, false if it's already stored.
    #[tracing::instrument(skip_all)]
    pub async fn save_blob(
        db: &mut DbTx<'_>,
        blob: &Blob,
    ) -> Result<bool, DbErr> {
        // Digest for the actual blob data
        let digest = match &blob.digest {
            Some(d) => d,
            None => return Ok(false),
        };

        // Digest for the blob object metadata
        let blob_bytes = blob.encode_to_vec();
        let blob_bytes_digest = Sha256::digest(&blob_bytes).to_vec();
        let digest_type = ContentDigestType::Sha256 as i32;

        let content_id = Self::add_content(
            db,
            &blob_bytes,
            &ContentDigest {
                r#type: digest_type,
                value: blob_bytes_digest.clone(),
            },
        )
        .await?;

        let content_id = match content_id {
            Some(content_id) => content_id,
            // Content exists, the blob row is gone if the blob was pruned.
            None => content::Entity::find()
                .select_only()
                .column(content::Column::Id)
                .filter(content::Column::DigestType.eq(digest_type))
                .filter(content::Column::DigestBytes.eq(blob_bytes_digest))
                .into_tuple::<i64>()
                .one(&*db)
                .await?
                .ok_or_else(|| {
                    DbErr::RecordNotFound(
                        "content of blob that failed to insert".to_owned(),
                    )
                })?,
        };

        let blob_insert =
            content_blob::Entity::insert(content_blob::ActiveModel {
                content_id: Set(content_id),
                digest_type: Set(digest.r#type as i16),
                digest_bytes: Set(digest.value.clone()),
                mime_type: Set(blob.mime_type.clone()),
                size: Set(blob.size),
            })
            .on_conflict(
                OnConflict::columns([
                    content_blob::Column::DigestType,
                    content_blob::Column::DigestBytes,
                ])
                .do_nothing()
                .to_owned(),
            )
            .exec(db)
            .await;

        match blob_insert {
            Ok(_) => Ok(true),
            Err(DbErr::RecordNotInserted) => Ok(false),
            Err(e) => Err(e),
        }
    }

    /// Add a blob that is upload to content store to our local blob index.
    #[tracing::instrument(skip_all)]
    pub(crate) async fn add_blob_index<C: Connection>(
        db: &mut C,
        key: String,
        digest: ContentDigest,
        size: i64,
    ) -> Result<(), DbErr> {
        blob_index::Entity::insert(blob_index::ActiveModel {
            key: ActiveValue::Set(key),
            digest_type: ActiveValue::Set(digest.r#type),
            digest_value: ActiveValue::Set(digest.value),
            size: ActiveValue::Set(size),
            last_modified: ActiveValue::Set(Utc::now().into()),
        })
        .on_conflict({
            // Unlikely, but let's ignore the error just in case.
            let mut c = OnConflict::new();
            c.do_nothing();
            c
        })
        .exec_without_returning(db)
        .await?;
        Ok(())
    }

    /// Returns the amount of blobs inserted.
    #[tracing::instrument(skip_all)]
    pub(crate) async fn update_blob_index<C: Connection>(
        db: &mut C,
        blobs: Vec<blob_index::ActiveModel>,
    ) -> Result<u64, DbErr> {
        blob_index::Entity::insert_many(blobs)
            .on_conflict({
                // If the blob is already in the index we don't have to do anything.
                let mut c = OnConflict::new();
                c.do_nothing();
                c
            })
            .exec_without_returning(db)
            .await
    }
}
