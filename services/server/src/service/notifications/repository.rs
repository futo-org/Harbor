use ::entity::{event, notification, notification_read_marker};
use sea_orm::sea_query::{
    Alias, Asterisk, CommonTableExpression, DeleteStatement, Expr, Func,
    OnConflict, PgFunc, ReturningClause, SelectStatement, WithClause,
};
use sea_orm::*;

use crate::db::Connection;
use crate::service::events::TargetEventKey;

pub struct Query;
pub struct Mutation;

impl Query {
    /// Notifications addressed to `identity` newer than its read marker,
    /// counted up to `cap`.
    #[tracing::instrument(skip_all)]
    pub async fn unread_count<C: Connection>(
        db: &mut C,
        identity: &str,
        cap: u64,
    ) -> Result<u64, DbErr> {
        let last_read_id =
            notification_read_marker::Entity::find_by_id(identity)
                .one(db)
                .await?
                .map(|marker| marker.last_read_id)
                .unwrap_or(0);

        // Only notifications whose trigger event still exists.
        let unread = sea_query::Query::select()
            .column((notification::Entity, notification::Column::Id))
            .from(notification::Entity)
            .inner_join(
                event::Entity,
                Condition::all()
                    .add(
                        Expr::col((event::Entity, event::Column::Collection))
                            .equals((
                                notification::Entity,
                                notification::Column::TriggerEventKeyCollection,
                            )),
                    )
                    .add(
                        Expr::col((event::Entity, event::Column::Identity))
                            .equals((
                                notification::Entity,
                                notification::Column::TriggerEventKeyIdentity,
                            )),
                    )
                    .add(
                        Expr::col((
                            event::Entity,
                            event::Column::PublicKeyType,
                        ))
                        .equals((
                            notification::Entity,
                            notification::Column::TriggerEventKeyPublicKeyType,
                        )),
                    )
                    .add(
                        Expr::col((event::Entity, event::Column::PublicKey))
                            .equals((
                                notification::Entity,
                                notification::Column::TriggerEventKeyPublicKey,
                            )),
                    )
                    .add(
                        Expr::col((event::Entity, event::Column::Sequence))
                            .equals((
                                notification::Entity,
                                notification::Column::TriggerEventKeySequence,
                            )),
                    ),
            )
            .and_where(Expr::col(notification::Column::ToIdentity).eq(identity))
            .and_where(
                Expr::col((notification::Entity, notification::Column::Id))
                    .gt(last_read_id),
            )
            .limit(cap)
            .to_owned();
        let count = sea_query::Query::select()
            .expr(Expr::cust("COUNT(*) AS num_items"))
            .from_subquery(unread, Alias::new("unread"))
            .to_owned();

        match db.query_one(&count).await? {
            Some(row) => Ok(row.try_get::<i64>("", "num_items")? as u64),
            None => Ok(0),
        }
    }

    /// Id of the notification to `identity` that `trigger` produced, if this
    /// server has it.
    #[tracing::instrument(skip_all)]
    pub async fn id_of_trigger<C: Connection>(
        db: &mut C,
        identity: &str,
        trigger: &TargetEventKey,
    ) -> Result<Option<i64>, DbErr> {
        notification::Entity::find()
            .select_only()
            .column(notification::Column::Id)
            .filter(notification::Column::ToIdentity.eq(identity))
            .filter(
                notification::Column::TriggerEventKeyCollection
                    .eq(trigger.collection),
            )
            .filter(
                notification::Column::TriggerEventKeyIdentity
                    .eq(&trigger.identity),
            )
            .filter(
                notification::Column::TriggerEventKeyPublicKeyType
                    .eq(trigger.public_key_type),
            )
            .filter(
                notification::Column::TriggerEventKeyPublicKey
                    .eq(trigger.public_key.clone()),
            )
            .filter(
                notification::Column::TriggerEventKeySequence
                    .eq(trigger.sequence),
            )
            .order_by_desc(notification::Column::Id)
            .into_tuple()
            .one(db)
            .await
    }

    /// Id of the newest notification addressed to `identity`.
    #[tracing::instrument(skip_all)]
    pub async fn newest_id<C: Connection>(
        db: &mut C,
        identity: &str,
    ) -> Result<Option<i64>, DbErr> {
        notification::Entity::find()
            .select_only()
            .column(notification::Column::Id)
            .filter(notification::Column::ToIdentity.eq(identity))
            .order_by_desc(notification::Column::Id)
            .into_tuple()
            .one(db)
            .await
    }

    /// Notifications addressed to `to_identity`, newest first.
    #[tracing::instrument(skip_all)]
    pub async fn list_for_identity<C: Connection>(
        db: &mut C,
        to_identity: &str,
        limit: u64,
        after_id: Option<i64>,
    ) -> Result<Vec<notification::Model>, DbErr> {
        let mut query = notification::Entity::find()
            .filter(notification::Column::ToIdentity.eq(to_identity))
            .order_by_desc(notification::Column::Id)
            .limit(limit);

        if let Some(after) = after_id {
            query = query.filter(notification::Column::Id.lt(after));
        }

        query.all(db).await
    }
}

impl Mutation {
    /// Returns false if the recipient already has it.
    #[tracing::instrument(skip_all)]
    pub async fn add<C: Connection>(
        db: &mut C,
        row: notification::ActiveModel,
    ) -> Result<bool, DbErr> {
        use notification::Column;

        let result = notification::Entity::insert(row)
            .on_conflict_do_nothing_on([
                Column::ToIdentity,
                Column::TriggerEventKeyIdentity,
                Column::TriggerEventKeyCollection,
                Column::TriggerEventKeySequence,
                Column::TriggerEventKeyPublicKeyType,
                Column::TriggerEventKeyPublicKey,
            ])
            .exec_without_returning(db)
            .await?;

        Ok(matches!(result, TryInsertResult::Inserted(1..)))
    }

    /// Moves `identity`'s read marker up to `up_to_id`, never backwards.
    #[tracing::instrument(skip_all)]
    pub async fn mark_read<C: Connection>(
        db: &mut C,
        identity: &str,
        up_to_id: i64,
    ) -> Result<(), DbErr> {
        use notification_read_marker::Column;

        let now = chrono::Utc::now();
        notification_read_marker::Entity::insert(
            notification_read_marker::ActiveModel {
                identity: Set(identity.to_string()),
                last_read_id: Set(up_to_id),
                updated_at: Set(now),
            },
        )
        .on_conflict(
            OnConflict::column(Column::Identity)
                .value(
                    Column::LastReadId,
                    Func::greatest([
                        Expr::col((
                            notification_read_marker::Entity,
                            Column::LastReadId,
                        )),
                        Expr::col((Alias::new("excluded"), Column::LastReadId)),
                    ]),
                )
                .update_column(Column::UpdatedAt)
                .to_owned(),
        )
        .exec_without_returning(db)
        .await?;

        Ok(())
    }

    /// Delete notifications triggered by an event.
    ///
    /// Returns the identities for which the notifications have changed and the
    /// number of notifications deleted.
    pub(crate) async fn delete_for_event<C: Connection>(
        db: &mut C,
        event: &TargetEventKey,
    ) -> Result<(Vec<String>, u64), DbErr> {
        let mut with = WithClause::new();

        let mut deleted_event_key = SelectStatement::new();
        deleted_event_key
            .expr(Expr::Value(event.collection.into()))
            .expr(Expr::Value(event.identity.clone().into()))
            .expr(Expr::Value(event.public_key_type.into()))
            .expr(Expr::Value(event.public_key.clone().into()))
            .expr(Expr::Value(event.sequence.into()));

        let mut cte = CommonTableExpression::new();
        const DELETED_EVENT_KEY: &str = "deleted_event_key";
        cte.table_name(DELETED_EVENT_KEY).query(deleted_event_key);
        with.cte(cte);

        let mut deleted_notifications = DeleteStatement::new();
        deleted_notifications
            .from_table(notification::Entity)
            .cond_where({
                Condition::any()
                .add(
                    Expr::tuple([
                        Expr::col(
                            notification::Column::TriggerEventKeyCollection
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TriggerEventKeyIdentity
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TriggerEventKeyPublicKeyType
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TriggerEventKeyPublicKey
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TriggerEventKeySequence
                                .as_column_ref(),
                        ),
                    ])
                    .in_subquery({
                        let mut q = SelectStatement::new();
                        q
                            .column(Asterisk)
                            .from(DELETED_EVENT_KEY);
                        q
                    }),
                )
                .add(
                    Expr::tuple([
                        Expr::col(
                            notification::Column::TargetEventKeyCollection
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TargetEventKeyIdentity
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TargetEventKeyPublicKeyType
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TargetEventKeyPublicKey
                                .as_column_ref(),
                        ),
                        Expr::col(
                            notification::Column::TargetEventKeySequence
                                .as_column_ref(),
                        ),
                    ])
                    .in_subquery({
                        let mut q = SelectStatement::new();
                        q
                            .column(Asterisk)
                            .from(DELETED_EVENT_KEY);
                        q
                    }),
                )
            })
            .returning(ReturningClause::Exprs(vec![Expr::col(
                notification::Column::ToIdentity.as_column_ref(),
            )]));

        let mut cte = CommonTableExpression::new();
        const DELETED_NOTIFICATIONS: &str = "deleted_notifications";
        cte.table_name(DELETED_NOTIFICATIONS)
            .query(deleted_notifications);
        with.cte(cte);

        let mut results = SelectStatement::new();
        results
            .expr(PgFunc::array_agg_distinct(Expr::col(
                notification::Column::ToIdentity,
            )))
            .expr(Func::count(Expr::col(Asterisk)))
            .from(DELETED_NOTIFICATIONS);

        let query = with.query(results);

        match db.query_one(&query).await? {
            Some(row) => {
                let identities =
                    row.try_get_by::<Option<_>, _>(0)?.unwrap_or(Vec::new());
                let deleted =
                    row.try_get_by::<Option<i64>, _>(1)?.unwrap_or(0) as u64;
                Ok((identities, deleted))
            }
            None => Ok((Vec::new(), 0)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sea_orm::{DatabaseBackend, MockDatabase, MockExecResult, Value};
    use std::collections::BTreeMap;

    fn sample_row(id: i64, kind: i32) -> notification::Model {
        let ts = chrono::DateTime::from_timestamp(0, 0).unwrap();
        notification::Model {
            id,
            kind,
            from_identity: "alice".to_string(),
            to_identity: "bob".to_string(),
            trigger_event_key_collection: 2,
            trigger_event_key_identity: "alice".to_string(),
            trigger_event_key_public_key_type: 1,
            trigger_event_key_public_key: vec![0xAB],
            trigger_event_key_sequence: 7,
            target_event_key_collection: 0,
            target_event_key_identity: String::new(),
            target_event_key_public_key_type: 0,
            target_event_key_public_key: Vec::new(),
            target_event_key_sequence: 0,
            created_at: ts,
            updated_at: ts,
        }
    }

    #[tokio::test]
    async fn returns_rows_mapped_with_kind() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_query_results([vec![sample_row(2, 2), sample_row(1, 1)]])
            .into_connection();

        let rows = Query::list_for_identity(&mut db, "bob", 50, None)
            .await
            .expect("query should succeed");

        assert_eq!(rows.len(), 2);
        // `kind` in particular must survive the read (it regressed once).
        assert_eq!((rows[0].id, rows[0].kind), (2, 2));
        assert_eq!((rows[1].id, rows[1].kind), (1, 1));
    }

    #[tokio::test]
    async fn without_cursor_filters_orders_and_limits() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_query_results([Vec::<notification::Model>::new()])
            .into_connection();

        Query::list_for_identity(&mut db, "bob", 25, None)
            .await
            .unwrap();

        let sql = format!("{:?}", db.into_transaction_log());
        assert!(sql.contains("to_identity"), "filters by recipient: {sql}");
        assert!(
            sql.contains("ORDER BY") && sql.contains("DESC"),
            "newest first: {sql}"
        );
        assert!(sql.to_uppercase().contains("LIMIT"), "bounded: {sql}");
        // The cursor predicate (`id < ?`) is the only `<` in the query.
        assert!(
            !sql.contains('<'),
            "no cursor predicate without after: {sql}"
        );
    }

    #[tokio::test]
    async fn with_cursor_adds_id_upper_bound() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_query_results([Vec::<notification::Model>::new()])
            .into_connection();

        Query::list_for_identity(&mut db, "bob", 25, Some(100))
            .await
            .unwrap();

        let sql = format!("{:?}", db.into_transaction_log());
        assert!(sql.contains('<'), "cursor adds an id upper-bound: {sql}");
    }

    fn id_row(id: i64) -> BTreeMap<&'static str, Value> {
        BTreeMap::from([("id", Value::BigInt(Some(id)))])
    }

    fn marker(
        identity: &str,
        last_read_id: i64,
    ) -> notification_read_marker::Model {
        notification_read_marker::Model {
            identity: identity.to_string(),
            last_read_id,
            updated_at: chrono::DateTime::from_timestamp(0, 0).unwrap(),
        }
    }

    fn count_row(count: i64) -> BTreeMap<&'static str, Value> {
        BTreeMap::from([("num_items", Value::BigInt(Some(count)))])
    }

    #[tokio::test]
    async fn unread_count_counts_ids_above_the_marker_in_sql() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_query_results([vec![marker("bob", 5)]])
            .append_query_results([vec![count_row(2)]])
            .into_connection();

        let count = Query::unread_count(&mut db, "bob", 100).await.unwrap();

        assert_eq!(count, 2);
        let sql = format!("{:?}", db.into_transaction_log());
        assert!(sql.contains("COUNT(*)"), "counts in the database: {sql}");
        assert!(sql.contains("to_identity"), "filters by recipient: {sql}");
        assert!(sql.contains("BigInt(Some(5))"), "above the marker: {sql}");
        assert!(sql.contains('>'), "only ids above the marker: {sql}");
        assert!(sql.to_uppercase().contains("LIMIT"), "capped: {sql}");
        assert!(
            sql.contains("INNER JOIN"),
            "skips notifications without a trigger event: {sql}"
        );
    }

    #[tokio::test]
    async fn unread_count_without_a_marker_counts_everything() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_query_results([
                Vec::<notification_read_marker::Model>::new(),
            ])
            .append_query_results([vec![count_row(1)]])
            .into_connection();

        let count = Query::unread_count(&mut db, "bob", 100).await.unwrap();

        assert_eq!(count, 1);
        let sql = format!("{:?}", db.into_transaction_log());
        assert!(
            sql.contains("BigInt(Some(0))"),
            "marker defaults to 0: {sql}"
        );
    }

    fn trigger() -> TargetEventKey {
        TargetEventKey {
            collection: 2,
            identity: "alice".to_string(),
            public_key_type: 1,
            public_key: vec![0xAB],
            sequence: 7,
        }
    }

    #[tokio::test]
    async fn id_of_trigger_matches_every_key_column_for_the_recipient() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_query_results([vec![id_row(9)]])
            .into_connection();

        let id = Query::id_of_trigger(&mut db, "bob", &trigger())
            .await
            .unwrap();

        assert_eq!(id, Some(9));
        let sql = format!("{:?}", db.into_transaction_log());
        for column in [
            "to_identity",
            "trigger_event_key_collection",
            "trigger_event_key_identity",
            "trigger_event_key_public_key_type",
            "trigger_event_key_public_key",
            "trigger_event_key_sequence",
        ] {
            assert!(sql.contains(column), "filters by {column}: {sql}");
        }
        assert!(
            sql.contains("ORDER BY") && sql.contains("DESC"),
            "newest duplicate wins: {sql}"
        );
    }

    #[tokio::test]
    async fn id_of_trigger_is_none_when_absent() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_query_results([Vec::<BTreeMap<&str, Value>>::new()])
            .into_connection();

        let id = Query::id_of_trigger(&mut db, "bob", &trigger())
            .await
            .unwrap();

        assert_eq!(id, None);
    }

    #[tokio::test]
    async fn newest_id_takes_the_highest_id_for_the_recipient() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_query_results([vec![id_row(42)]])
            .into_connection();

        let id = Query::newest_id(&mut db, "bob").await.unwrap();

        assert_eq!(id, Some(42));
        let sql = format!("{:?}", db.into_transaction_log());
        assert!(sql.contains("to_identity"), "filters by recipient: {sql}");
        assert!(
            sql.contains("ORDER BY") && sql.contains("DESC"),
            "newest first: {sql}"
        );
    }

    fn exec_result(rows_affected: u64) -> MockExecResult {
        MockExecResult {
            last_insert_id: 0,
            rows_affected,
        }
    }

    #[tokio::test]
    async fn add_stores_a_new_notification() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_exec_results([exec_result(1)])
            .into_connection();

        let stored = Mutation::add(&mut db, sample_row(1, 1).into())
            .await
            .unwrap();

        assert!(stored);
        let sql = format!("{:?}", db.into_transaction_log());
        assert!(
            sql.contains("ON CONFLICT") && sql.contains("trigger_event_key"),
            "one per recipient and trigger: {sql}"
        );
        assert!(sql.contains("DO NOTHING"), "keeps the first one: {sql}");
    }

    #[tokio::test]
    async fn add_skips_a_notification_already_stored() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_exec_results([exec_result(0)])
            .into_connection();

        let stored = Mutation::add(&mut db, sample_row(1, 1).into())
            .await
            .unwrap();

        assert!(!stored);
    }

    #[tokio::test]
    async fn mark_read_upserts_without_moving_backwards() {
        let mut db = MockDatabase::new(DatabaseBackend::Postgres)
            .append_exec_results([MockExecResult {
                last_insert_id: 0,
                rows_affected: 1,
            }])
            .into_connection();

        Mutation::mark_read(&mut db, "bob", 42).await.unwrap();

        let sql = format!("{:?}", db.into_transaction_log());
        assert!(sql.contains("ON CONFLICT"), "upserts the marker: {sql}");
        assert!(sql.contains("GREATEST"), "keeps the higher id: {sql}");
        assert!(sql.contains("BigInt(Some(42))"), "stores the id: {sql}");
    }
}
