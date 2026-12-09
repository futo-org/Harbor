//! `list_reports`: a page of this server's reported events, oldest first.

use std::collections::HashSet;

use tonic::Status;

use crate::service::context::AuthContext;
use crate::service::identity::rpc::common::require_moderator;
use crate::service::moderation::repository::{self, ReportRow};
use crate::service::moderation::rpc::common::{
    decode_cursor, event_key, page_info, page_limit,
};
use crate::service::proto::{
    ListReportsRequest, ListReportsResponse, ReportReason, ReportStatus,
    ReportSummary,
};

pub async fn handle(
    mut ctx: AuthContext,
    req: ListReportsRequest,
) -> Result<ListReportsResponse, Status> {
    require_moderator(&mut ctx).await?;

    let page = req.page_params.clone().unwrap_or_default();
    let limit = page_limit(page.limit);
    let after = decode_cursor(page.forward_token.as_deref())?;
    let status = match req.status() {
        ReportStatus::Unspecified => None,
        status => Some(status as i16),
    };

    // Over-fetch one to detect a following page.
    let mut rows =
        repository::Query::list_reports(&mut ctx.db, limit + 1, after, status)
            .await
            .map_err(|e| {
                tracing::error!(error = %e, "list_reports db error");
                Status::internal("internal server error")
            })?;
    let has_next_page = rows.len() > limit as usize;
    rows.truncate(limit as usize);

    let page_info = page_info(
        rows.first().map(|r| r.latest_event_id),
        rows.last().map(|r| r.latest_event_id),
        after.is_some(),
        has_next_page,
    );
    Ok(ListReportsResponse {
        reports: rows.into_iter().map(summary).collect(),
        page_info: Some(page_info),
    })
}

/// Reporters listed per entry.
const REPORTERS_SHOWN: usize = 5;

fn summary(row: ReportRow) -> ReportSummary {
    let mut reasons: Vec<ReportReason> = Vec::new();
    for (category, additional_info) in
        row.categories.into_iter().zip(row.additional_infos)
    {
        let category = category as i32;
        match reasons.iter_mut().find(|reason| {
            reason.category == category
                && reason.additional_info == additional_info
        }) {
            Some(reason) => reason.report_count += 1,
            None => reasons.push(ReportReason {
                category,
                additional_info,
                report_count: 1,
            }),
        }
    }
    let mut reporters = row.reporters;
    let mut seen = HashSet::new();
    reporters.retain(|reporter| seen.insert(reporter.clone()));
    reporters.truncate(REPORTERS_SHOWN);

    ReportSummary {
        target: Some(event_key(
            row.event_key_collection,
            &row.event_key_identity,
            row.event_key_public_key_type,
            &row.event_key_public_key,
            row.event_key_sequence,
        )),
        reasons,
        report_count: row.report_count as u32,
        reporters,
        latest_reported_at: row.latest_reported_at.timestamp_millis(),
        status: row.status.unwrap_or(ReportStatus::Open as i16) as i32,
        resolved_by: row.resolved_by.unwrap_or_default(),
        resolved_at: row.resolved_at.map(|t| t.timestamp_millis()).unwrap_or(0),
    }
}
