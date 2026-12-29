use ::entity::{content, content_report, event, report_resolution};
use polycentric_common::models::collections;
use sea_orm::prelude::{DateTimeUtc, DateTimeWithTimeZone};
use sea_orm::sea_query::{
    Expr, ExprTrait, Func, InsertStatement, OnConflict, Order,
    Query as SeaQuery, SelectStatement,
};
use sea_orm::*;

use crate::db::Connection;
use crate::service::events::TargetEventKey;
use crate::service::proto::ReportStatus;

/// Every report on one event, with its resolution.
#[derive(Debug, Clone, FromQueryResult)]
pub struct ReportRow {
    pub event_key_collection: i16,
    pub event_key_identity: String,
    pub event_key_public_key_type: i16,
    pub event_key_public_key: Vec<u8>,
    pub event_key_sequence: i64,
    pub report_count: i64,
    /// Newest report event, the paging cursor.
    pub latest_event_id: i64,
    pub latest_reported_at: DateTimeWithTimeZone,
    /// Per report event, oldest first, as are the two below.
    pub categories: Vec<i16>,
    pub additional_infos: Vec<String>,
    pub reporters: Vec<String>,
    pub status: Option<i16>,
    pub resolved_by: Option<String>,
    pub resolved_at: Option<DateTimeUtc>,
}

const LATEST_EVENT_ID: &str = "latest_event_id";

const TARGET_COLUMNS: [content_report::Column; 5] = [
    content_report::Column::EventKeyCollection,
    content_report::Column::EventKeyIdentity,
    content_report::Column::EventKeyPublicKeyType,
    content_report::Column::EventKeyPublicKey,
    content_report::Column::EventKeySequence,
];

/// `column` of an open report's resolution if there is one, else of the
/// latest decision.
fn deciding_resolution(column: &str) -> String {
    format!(
        r#"(ARRAY_AGG("report_resolution"."{column}" ORDER BY COALESCE("report_resolution"."status", {open}) = {open} DESC, "report_resolution"."resolved_at" DESC))[1]"#,
        open = ReportStatus::Open as i16,
    )
}

/// `column` of each report event, oldest first.
fn per_report(column: &str) -> String {
    format!(r#"ARRAY_AGG({column} ORDER BY "events"."id")"#)
}

pub struct Query;

impl Query {
    /// Oldest first. `after` is the previous page's last `latest_event_id`;
    /// `status` keeps one `ReportStatus`.
    #[tracing::instrument(skip_all)]
    pub async fn list_reports<C: Connection>(
        db: &mut C,
        limit: u64,
        after: Option<i64>,
        status: Option<i16>,
    ) -> Result<Vec<ReportRow>, DbErr> {
        let query = list_reports_query(limit, after, status);
        ReportRow::find_by_statement(db.get_database_backend().build(&query))
            .all(db)
            .await
    }
}

fn list_reports_query(
    limit: u64,
    after: Option<i64>,
    status: Option<i16>,
) -> SelectStatement {
    let event_id = Expr::col((event::Entity, event::Column::Id));

    let mut query = SeaQuery::select();
    query
        .columns(TARGET_COLUMNS.map(|column| (content_report::Entity, column)))
        .expr_as(Func::count(event_id.clone()), "report_count")
        .expr_as(Func::max(event_id.clone()), LATEST_EVENT_ID)
        .expr_as(
            Func::max(Expr::col((event::Entity, event::Column::CreatedAt))),
            "latest_reported_at",
        )
        .expr_as(
            Expr::cust(per_report(r#""content_report"."category""#)),
            "categories",
        )
        .expr_as(
            Expr::cust(per_report(r#""content_report"."additional_info""#)),
            "additional_infos",
        )
        .expr_as(
            Expr::cust(per_report(r#""events"."identity""#)),
            "reporters",
        )
        .expr_as(Expr::cust(deciding_resolution("status")), "status")
        .expr_as(
            Expr::cust(deciding_resolution("resolved_by")),
            "resolved_by",
        )
        .expr_as(
            Expr::cust(deciding_resolution("resolved_at")),
            "resolved_at",
        )
        .from(content_report::Entity)
        .inner_join(
            content::Entity,
            Expr::col((content::Entity, content::Column::Id)).equals((
                content_report::Entity,
                content_report::Column::ContentId,
            )),
        )
        .inner_join(
            event::Entity,
            Expr::col((event::Entity, event::Column::ContentDigestType))
                .equals((content::Entity, content::Column::DigestType))
                .and(
                    Expr::col((
                        event::Entity,
                        event::Column::ContentDigestBytes,
                    ))
                    .equals((content::Entity, content::Column::DigestBytes)),
                )
                .and(
                    Expr::col((event::Entity, event::Column::Collection)).eq(
                        Expr::Constant(collections::REPORTS.into()),
                    ),
                ),
        )
        .left_join(
            report_resolution::Entity,
            Expr::col((
                report_resolution::Entity,
                report_resolution::Column::ContentId,
            ))
            .equals((
                content_report::Entity,
                content_report::Column::ContentId,
            )),
        )
        .order_by(LATEST_EVENT_ID, Order::Asc)
        .limit(limit);
    for column in TARGET_COLUMNS {
        query.group_by_col((content_report::Entity, column));
    }
    if let Some(status) = status {
        query.and_having(
            Func::coalesce([
                Expr::cust(deciding_resolution("status")),
                Expr::Constant((ReportStatus::Open as i16).into()),
            ])
            .eq(status),
        );
    }
    if let Some(after) = after {
        query.and_having(Func::max(event_id).gt(after));
    }
    query
}

pub struct Mutation;

impl Mutation {
    /// Sets every report on the event at `key` to `status`.
    #[tracing::instrument(skip_all)]
    pub async fn set_status_on_target<C: Connection>(
        db: &mut C,
        key: &TargetEventKey,
        status: ReportStatus,
        moderator: &str,
    ) -> Result<(), DbErr> {
        let reports = Condition::all()
            .add(content_report::Column::EventKeyCollection.eq(key.collection))
            .add(
                content_report::Column::EventKeyIdentity
                    .eq(key.identity.clone()),
            )
            .add(
                content_report::Column::EventKeyPublicKeyType
                    .eq(key.public_key_type),
            )
            .add(
                content_report::Column::EventKeyPublicKey
                    .eq(key.public_key.clone()),
            )
            .add(content_report::Column::EventKeySequence.eq(key.sequence));
        db.execute(&decide_matching(reports, status, moderator)?)
            .await?;
        Ok(())
    }

    /// After `author` was banned.
    #[tracing::instrument(skip_all)]
    pub async fn resolve_reports_by_author<C: Connection>(
        db: &mut C,
        author: &str,
        moderator: &str,
    ) -> Result<(), DbErr> {
        let reports = Condition::all()
            .add(content_report::Column::EventKeyIdentity.eq(author));
        db.execute(&decide_matching(
            reports,
            ReportStatus::Resolved,
            moderator,
        )?)
        .await?;
        Ok(())
    }
}

/// Upserts `status` by `moderator` for every report matching `reports`.
fn decide_matching(
    reports: Condition,
    status: ReportStatus,
    moderator: &str,
) -> Result<InsertStatement, DbErr> {
    let mut decisions = SeaQuery::select();
    decisions
        .column(content_report::Column::ContentId)
        .expr(Expr::val(status as i16))
        .expr(Expr::val(moderator.to_string()))
        .expr(Expr::current_timestamp())
        .from(content_report::Entity)
        .cond_where(reports);

    let mut insert = SeaQuery::insert();
    insert
        .into_table(report_resolution::Entity)
        .columns([
            report_resolution::Column::ContentId,
            report_resolution::Column::Status,
            report_resolution::Column::ResolvedBy,
            report_resolution::Column::ResolvedAt,
        ])
        .select_from(decisions)
        .map_err(|e| DbErr::Custom(format!("resolve reports insert: {e}")))?
        .on_conflict(resolution_upsert());
    Ok(insert)
}

fn resolution_upsert() -> OnConflict {
    OnConflict::column(report_resolution::Column::ContentId)
        .update_columns([
            report_resolution::Column::Status,
            report_resolution::Column::ResolvedBy,
            report_resolution::Column::ResolvedAt,
        ])
        .to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use sea_orm::sea_query::PostgresQueryBuilder;

    #[test]
    fn list_reports_groups_per_target_and_pages_on_the_newest_event() {
        let (sql, values) = list_reports_query(10, Some(400), Some(1))
            .build(PostgresQueryBuilder);
        println!("{sql}\n{values:?}");
        assert!(sql.contains(r#"COUNT("events"."id") AS "report_count""#));
        assert!(sql.contains(r#"MAX("events"."id") AS "latest_event_id""#));
        assert!(sql.contains(
            r#"ARRAY_AGG("content_report"."category" ORDER BY "events"."id") AS "categories""#
        ));
        assert!(sql.contains(r#"LEFT JOIN "report_resolution""#));
        assert!(sql.contains(
            r#"GROUP BY "content_report"."event_key_collection", "content_report"."event_key_identity", "content_report"."event_key_public_key_type", "content_report"."event_key_public_key", "content_report"."event_key_sequence" HAVING"#
        ));
        assert!(sql.contains(
            r#"HAVING COALESCE((ARRAY_AGG("report_resolution"."status" ORDER BY"#
        ));
        assert!(sql.contains(r#"AND MAX("events"."id") > $"#));
        assert!(sql.contains(r#"ORDER BY "latest_event_id" ASC LIMIT $"#));
    }

    #[test]
    fn list_reports_without_filters_has_no_where_or_having() {
        let (sql, _) =
            list_reports_query(10, None, None).build(PostgresQueryBuilder);
        assert!(!sql.contains("WHERE"), "{sql}");
        assert!(!sql.contains("HAVING"), "{sql}");
    }

    #[test]
    fn decide_matching_upserts_from_the_report_rows() {
        let reports = Condition::all()
            .add(content_report::Column::EventKeyIdentity.eq("author"));
        let (sql, values) =
            decide_matching(reports, ReportStatus::Dismissed, "moderator")
                .unwrap()
                .build(PostgresQueryBuilder);
        println!("{sql}\n{values:?}");
        assert!(sql.starts_with(r#"INSERT INTO "report_resolution""#));
        assert!(sql.contains(r#"FROM "content_report" WHERE"#));
        assert!(sql.contains(
            r#"ON CONFLICT ("content_id") DO UPDATE SET "status" = "excluded"."status""#
        ));
    }
}
