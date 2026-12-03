//! Postgres advisory locks.

use std::ops::{Deref, DerefMut};

use sea_orm::DbErr;
use sea_orm::sea_query::{Expr, PgFunc, SelectStatement};
use sha2::{Digest, Sha256};
use tokio_util::either::Either;

use crate::db::{Connection, DbConn, DbTx};

/// Postgres lock.
///
/// All advisory locks share one key space, so every key is created here: the
/// kind in the low 32 bits and, for per-identity locks, a hash of the
/// identity in the high 32 bits.
pub(crate) struct AdvisoryLock(i64);

const GRAVITY: i64 = 1;
const BLOB_PRUNE: i64 = 2;
const IDENTITY_PRUNE: i64 = 3;
const IDENTITY_DOCUMENT: i64 = 4;

impl AdvisoryLock {
    pub(crate) const fn gravity() -> AdvisoryLock {
        AdvisoryLock(GRAVITY)
    }

    pub(crate) fn blob_prune() -> AdvisoryLock {
        AdvisoryLock(BLOB_PRUNE)
    }

    pub(crate) fn identity_prune(identity: &str) -> AdvisoryLock {
        let mut key_bytes = IDENTITY_PRUNE.to_be_bytes();
        let mut indices = (0..4).into_iter().cycle();
        for b in identity.as_bytes() {
            let idx = indices.next().unwrap_or(0);
            key_bytes[idx] ^= b;
        }
        AdvisoryLock(i64::from_be_bytes(key_bytes))
    }

    /// Lock for writes to `identity`'s document and event proofs.
    pub(crate) fn identity_document(identity: &str) -> AdvisoryLock {
        // Hashed here, not in Postgres, so every instance agrees on the key.
        let hash = Sha256::digest(identity.as_bytes());
        let mut key_bytes = IDENTITY_DOCUMENT.to_be_bytes();
        key_bytes[..4].copy_from_slice(&hash[..4]);
        AdvisoryLock(i64::from_be_bytes(key_bytes))
    }

    /// Try to lock the key until the transaction ends, without waiting.
    ///
    /// In production/staging we run multiple instances of the server
    /// simultaneously, this means the varios cron jobs are run concurrently.
    /// For some jobs that's fine, but for others it's a problem or even just
    /// wasteful.
    ///
    /// To prevent concurrent jobs doing the same things we use Postgres
    /// advisory locks. We lock a key, and as long as all keys are created using
    /// the same method, we can ensure that only a single job of the same kind
    /// runs concurrently.
    ///
    /// We could use row level locking as well, but then we lock all out all
    /// other users of the rows, which is not ideal for rows that are accessed a
    /// lot (especially if it's not needed).
    pub(crate) async fn try_lock(
        self,
        tx: &mut DbTx<'_>,
    ) -> Result<bool, DbErr> {
        let mut query = SelectStatement::new();
        query.expr(PgFunc::try_advisory_xact_lock(Expr::Constant(
            self.0.into(),
        )));
        if tx
            .query_one(&query)
            .await?
            .map_or(Ok(false), |r| r.try_get_by(0))?
        {
            Ok(true)
        } else {
            Ok(false)
        }
    }

    /// Lock the key until the transaction ends, waiting for it if needed.
    pub(crate) async fn lock(self, tx: &mut DbTx<'_>) -> Result<(), DbErr> {
        let mut query = SelectStatement::new();
        query.expr(PgFunc::advisory_xact_lock(Expr::Constant(self.0.into())));
        tx.execute(&query).await?;
        Ok(())
    }

    /// Similar to [`AdvisoryLock::try_lock`], but doesn't lock for just the
    /// transaction, but the entire session of the connection (i.e. locks while
    /// it's alive).
    ///
    /// Return value:
    ///  * `Ok(GuardConn)` -> acquired the lock.
    ///  * `Ok(DbConn)` -> failed to acquire lock (not an error).
    ///  * `Err((DbConn, DbErr))` -> locking failed.
    #[allow(clippy::result_large_err)]
    pub(crate) async fn try_session_lock(
        self,
        db: DbConn,
    ) -> Result<Either<GuardConn, DbConn>, (DbConn, DbErr)> {
        let mut query = SelectStatement::new();
        let key = self.0;
        query.expr(PgFunc::try_advisory_lock(Expr::Constant(key.into())));
        let locked = match db.query_one(&query).await {
            Ok(Some(row)) => match row.try_get_by(0) {
                Ok(Some(locked)) => locked,
                Ok(None) => false,
                Err(err) => return Err((db, err)),
            },
            Ok(None) => false,
            Err(err) => return Err((db, err)),
        };
        if locked {
            Ok(Either::Left(GuardConn { db: Some(db), key }))
        } else {
            Ok(Either::Right(db))
        }
    }
}

/// Connection that guards a session lock.
#[must_use]
pub(crate) struct GuardConn {
    db: Option<DbConn>,
    key: i64,
}

impl GuardConn {
    /// Unlock the advisory session lock, returning the underlying connection.
    pub(crate) async fn unlock(mut self) -> Result<DbConn, DbErr> {
        let mut db = self.db.take().unwrap();
        match session_unlock(&mut db, self.key).await {
            Ok(()) => Ok(db),
            Err(err) => {
                if let Err(error) = db.close().await {
                    tracing::warn!(%error, "failed to close connection after failing to unlock session lock");
                }
                Err(err)
            }
        }
    }
}

impl Deref for GuardConn {
    type Target = DbConn;

    fn deref(&self) -> &Self::Target {
        self.db.as_ref().unwrap()
    }
}

impl DerefMut for GuardConn {
    fn deref_mut(&mut self) -> &mut Self::Target {
        self.db.as_mut().unwrap()
    }
}

impl Drop for GuardConn {
    fn drop(&mut self) {
        let Some(mut db) = self.db.take() else {
            return;
        };
        let key = self.key;
        tokio::spawn(async move {
            match session_unlock(&mut db, key).await {
                Ok(()) => db.return_to_pool().await,
                Err(error) => {
                    tracing::warn!(%error, "failed to unlock session lock");
                    if let Err(error) = db.close().await {
                        tracing::warn!(%error, "failed to close connection after failing to unlock session lock");
                    }
                }
            }
        });
    }
}

async fn session_unlock(db: &mut DbConn, key: i64) -> Result<(), DbErr> {
    let mut query = SelectStatement::new();
    query.expr(PgFunc::advisory_unlock(Expr::Constant(key.into())));
    let unlocked = db
        .query_one(&query)
        .await?
        .map_or(Ok(false), |r| r.try_get_by(0))?;
    if unlocked {
        Ok(())
    } else {
        Err(DbErr::Custom(format!(
            "failed to unlock advisory lock '{key}', lock not held",
        )))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identity_document_keys_stay_in_their_kind() {
        for identity in ["", "a", "did:example:alice"] {
            let key = AdvisoryLock::identity_document(identity).0;
            assert_eq!(key & 0xffff_ffff, IDENTITY_DOCUMENT);
        }
        assert_ne!(
            AdvisoryLock::identity_document("a").0,
            AdvisoryLock::identity_document("b").0,
        );
    }
}
