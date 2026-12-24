import type { v2 as V2 } from '@polycentric/react-native-sdk';
import { combineReports } from './combine-reports';

// The real SDK needs the wasm core.
jest.mock('@polycentric/react-native-sdk', () => ({
  v2: {
    ReportStatus: { UNSPECIFIED: 0, OPEN: 1, RESOLVED: 2, DISMISSED: 3 },
    ReportCategory: { SPAM: 1, HATE: 11 },
  },
}));
jest.mock('@/src/common/lib/polycentric-hooks/helpers', () => ({
  eventKeyId: (key: V2.EventKey) => `${key.identity}:${key.sequence}`,
}));

const { v2 } = jest.requireMock('@polycentric/react-native-sdk') as {
  v2: typeof V2;
};

function target(sequence: bigint): V2.EventKey {
  return { collection: 2, identity: 'author', sequence };
}

function response(
  ...reports: Partial<V2.ReportSummary>[]
): V2.ListReportsResponse {
  return {
    reports: reports.map((report) => ({
      reportCount: 0,
      reporters: [],
      latestReportedAt: 0n,
      status: v2.ReportStatus.OPEN,
      resolvedBy: '',
      resolvedAt: 0n,
      reasons: [],
      ...report,
    })),
  };
}

const spam = { category: v2.ReportCategory.SPAM, additionalInfo: 'spammy' };
const hate = { category: v2.ReportCategory.HATE, additionalInfo: '' };

test('combines the same event across servers into one entry', () => {
  const reports = combineReports(
    new Map([
      [
        'https://a',
        response({
          target: target(7n),
          reasons: [
            { ...spam, reportCount: 2 },
            { ...hate, reportCount: 1 },
          ],
          reporters: ['alice', 'bob'],
          latestReportedAt: 200n,
          status: v2.ReportStatus.OPEN,
        }),
      ],
      [
        'https://b',
        response(
          {
            target: target(7n),
            reasons: [{ ...spam, reportCount: 3 }],
            reporters: ['bob', 'carol'],
            latestReportedAt: 300n,
            status: v2.ReportStatus.OPEN,
          },
          {
            target: target(8n),
            reasons: [{ ...hate, reportCount: 1 }],
            reporters: ['dave'],
            latestReportedAt: 100n,
            status: v2.ReportStatus.OPEN,
          },
        ),
      ],
    ]),
  );

  // Oldest first.
  expect(reports.map((report) => report.target.sequence)).toEqual([8n, 7n]);
  const combined = reports[1];
  expect(combined.servers).toEqual(['https://a', 'https://b']);
  expect(combined.reporters).toEqual(['alice', 'bob', 'carol']);
  expect(combined.latestReportedAt).toBe(300n);
  // The larger count, not the sum.
  expect(combined.reasons).toEqual([
    { ...spam, reportCount: 3 },
    { ...hate, reportCount: 1 },
  ]);
  expect(combined.reportCount).toBe(4);
});

test('an entry is open while it is open on any server', () => {
  const resolved = {
    target: target(7n),
    status: v2.ReportStatus.RESOLVED,
    resolvedBy: 'mod-a',
    resolvedAt: 500n,
  };
  const [mixed] = combineReports(
    new Map([
      ['https://a', response(resolved)],
      [
        'https://b',
        response({ target: target(7n), status: v2.ReportStatus.OPEN }),
      ],
    ]),
  );
  expect(mixed.status).toBe(v2.ReportStatus.OPEN);

  const [decided] = combineReports(
    new Map([
      ['https://a', response(resolved)],
      [
        'https://b',
        response({
          target: target(7n),
          status: v2.ReportStatus.DISMISSED,
          resolvedBy: 'mod-b',
          resolvedAt: 900n,
        }),
      ],
    ]),
  );
  // Otherwise the latest decision.
  expect(decided.status).toBe(v2.ReportStatus.DISMISSED);
  expect(decided.resolvedBy).toBe('mod-b');
});
