import {
  COLLECTION,
  decodeBytesByServer,
  encodeBytesByServer,
  FetchMode,
  Query,
  v2,
} from '@polycentric/react-native-sdk';
import { useMemo } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { setQueryCache, useQuery } from '@/src/common/query/hooks/useQuery';
import { combineReports, type ReportEntry } from '../lib/combine-reports';
import { publishReport } from '../lib/publish-report';
import useModerationStatus from './useModerationStatus';

export const REPORTS_PER_SERVER = 50;

export interface ReportsState {
  isLoading: boolean;
  reports: ReportEntry[];
  truncated: boolean;
  deletePost: (report: ReportEntry) => Promise<void>;
  banAuthor: (report: ReportEntry) => Promise<void>;
  label: (report: ReportEntry, category: v2.ReportCategory) => Promise<void>;
  setStatus: (report: ReportEntry, status: v2.ReportStatus) => Promise<void>;
}

/** Reported events across the moderated servers, one entry per event. */
export default function useReports(status: v2.ReportStatus): ReportsState {
  const { client, actor, requireActor } = usePolycentric();
  const { moderatedServers: servers, isLoading: serversLoading } =
    useModerationStatus();

  const queryKey = ['list_reports', String(status), ...servers];
  const result = useQuery(
    queryKey,
    new Query.ListReports({ limit: REPORTS_PER_SERVER, status }),
    { fetchMode: FetchMode.Default, servers },
    servers.length > 0,
  );

  const byServer = useMemo(() => {
    const decoded = new Map<string, v2.ListReportsResponse>();
    if (!result.data) return decoded;
    for (const [server, bytes] of decodeBytesByServer(result.data)) {
      decoded.set(server, v2.ListReportsResponse.fromBinary(bytes));
    }
    return decoded;
  }, [result.data]);

  const reports = useMemo(() => combineReports(byServer), [byServer]);
  const truncated = [...byServer.values()].some(
    (response) => response.pageInfo?.hasNextPage,
  );

  // Update the cached page so the row moves at once, then drop the
  // rust-side entry so the next fetch re-asks the servers.
  const patchCache = (
    done: string[],
    affected: (row: v2.ReportSummary) => boolean,
    newStatus: v2.ReportStatus,
  ) => {
    const keepRow = status === v2.ReportStatus.UNSPECIFIED;
    const patched = new Map<string, Uint8Array>();
    for (const [s, response] of byServer) {
      let rows = response.reports;
      if (done.includes(s)) {
        rows = keepRow
          ? rows.map((row) =>
              affected(row)
                ? {
                    ...row,
                    status: newStatus,
                    resolvedBy: actor?.identity ?? '',
                    resolvedAt: BigInt(Date.now()),
                  }
                : row,
            )
          : rows.filter((row) => !affected(row));
      }
      patched.set(
        s,
        v2.ListReportsResponse.toBinary(
          v2.ListReportsResponse.create({ ...response, reports: rows }),
        ),
      );
    }
    setQueryCache(queryKey, { data: encodeBytesByServer(patched) });
    client.core.invalidateQuery(queryKey);
  };

  // Patches the cache for the servers that succeeded, then rethrows.
  const onEachServer = async (
    report: ReportEntry,
    action: (server: string) => Promise<void>,
    affected: (row: v2.ReportSummary) => boolean,
    newStatus: v2.ReportStatus,
  ) => {
    const results = await Promise.allSettled(report.servers.map(action));
    const done = report.servers.filter(
      (_, index) => results[index].status === 'fulfilled',
    );
    if (done.length > 0) patchCache(done, affected, newStatus);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  };

  const onTarget = (target: v2.EventKey) => (row: v2.ReportSummary) =>
    row.target !== undefined && v2.EventKey.equals(row.target, target);

  const deletePost = async (report: ReportEntry) => {
    const { target } = report;
    if (target.collection === COLLECTION.IDENTITY) return;
    const actor = requireActor();
    await onEachServer(
      report,
      (server) => actor.deleteContent(server, target),
      onTarget(target),
      v2.ReportStatus.RESOLVED,
    );
  };

  const banAuthor = async (report: ReportEntry) => {
    const author = report.target.identity;
    const actor = requireActor();
    await onEachServer(
      report,
      (server) => actor.setBanStatus(server, author, true),
      (row) => row.target?.identity === author,
      v2.ReportStatus.RESOLVED,
    );
  };

  const setStatus = async (report: ReportEntry, newStatus: v2.ReportStatus) => {
    const { target } = report;
    const actor = requireActor();
    await onEachServer(
      report,
      (server) => actor.resolveReport(server, target, newStatus),
      onTarget(target),
      newStatus,
    );
  };

  // A moderator's report is republished as a label by the moderation service.
  const label = async (report: ReportEntry, category: v2.ReportCategory) => {
    await publishReport(requireActor(), report.target, category, '');
    await setStatus(report, v2.ReportStatus.RESOLVED);
  };

  return {
    isLoading:
      servers.length === 0
        ? serversLoading
        : result.isLoading && result.data === undefined,
    reports,
    truncated,
    deletePost,
    banAuthor,
    label,
    setStatus,
  };
}
