import { v2 } from '@polycentric/react-native-sdk';
import { eventKeyId } from '@/src/common/lib/polycentric-hooks/helpers';

/** The reports on one event, combined across servers. */
export type ReportEntry = {
  key: string;
  target: v2.EventKey;
  /** Actions go to each of these. */
  servers: string[];
  reasons: v2.ReportReason[];
  reportCount: number;
  reporters: string[];
  latestReportedAt: bigint;
  /** Open while open on any server. */
  status: v2.ReportStatus;
  resolvedBy: string;
  resolvedAt: bigint;
};

type TargetRows = {
  target: v2.EventKey;
  servers: string[];
  rows: v2.ReportSummary[];
};

/** One entry per reported event, oldest first. */
export function combineReports(
  byServer: Map<string, v2.ListReportsResponse>,
): ReportEntry[] {
  const byTarget = new Map<string, TargetRows>();
  for (const [server, response] of byServer) {
    for (const row of response.reports) {
      if (!row.target) continue;
      const key = eventKeyId(row.target);
      const group = byTarget.get(key) ?? {
        target: row.target,
        servers: [],
        rows: [],
      };
      group.servers.push(server);
      group.rows.push(row);
      byTarget.set(key, group);
    }
  }

  return [...byTarget]
    .map(([key, group]) => combineRows(key, group))
    .sort((a, b) => Number(a.latestReportedAt - b.latestReportedAt));
}

function combineRows(
  key: string,
  { target, servers, rows }: TargetRows,
): ReportEntry {
  const reasons = combineReasons(rows);
  const decision = decidingRow(rows);

  return {
    key,
    target,
    servers,
    reasons,
    reportCount: reasons.reduce((sum, reason) => sum + reason.reportCount, 0),
    reporters: [...new Set(rows.flatMap((row) => row.reporters))],
    latestReportedAt: latestBy(rows, (row) => row.latestReportedAt)
      .latestReportedAt,
    status: decision.status,
    resolvedBy: decision.resolvedBy,
    resolvedAt: decision.resolvedAt,
  };
}

/** Servers hold copies of the same reports, so counts take the maximum. */
function combineReasons(rows: v2.ReportSummary[]): v2.ReportReason[] {
  const reasons = new Map<string, v2.ReportReason>();
  for (const reason of rows.flatMap((row) => row.reasons)) {
    const key = `${reason.category}|${reason.additionalInfo}`;
    const known = reasons.get(key);
    if (!known || reason.reportCount > known.reportCount) {
      reasons.set(key, reason);
    }
  }
  return [...reasons.values()];
}

/** An open row if there is one, else the most recently decided. */
function decidingRow(rows: v2.ReportSummary[]): v2.ReportSummary {
  return (
    rows.find((row) => row.status === v2.ReportStatus.OPEN) ??
    latestBy(rows, (row) => row.resolvedAt)
  );
}

function latestBy(
  rows: v2.ReportSummary[],
  time: (row: v2.ReportSummary) => bigint,
): v2.ReportSummary {
  return rows.reduce((latest, row) =>
    time(row) > time(latest) ? row : latest,
  );
}
