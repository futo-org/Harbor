import { setTimeout as sleep } from 'node:timers/promises';
import { log } from '@polycentric/service-log';
import { fetchHttp } from './fetchHttp.js';
import {
  fetchAttempts,
  fetchRetries,
  metadataFields,
  scrapeDuration,
  scrapes,
  statusClass,
} from './metrics.js';
import { httpFetchGroup, runScheduledTask } from './scheduler.js';
import { hostOf } from './server.js';

export type LinkMetadata = {
  title?: string | null;
  description?: string | null;
  image?: string | null;
  url?: string;
};

export type PageFetcher = (
  targetUrl: string,
  signal: AbortSignal,
) => Promise<{
  statusCode: number;
  metadata?: LinkMetadata;
  bytes?: number;
  challenge?: boolean;
}>;

// The target returned a non-2xx status. Carries it so the caller reports the
// real cause (e.g. rate-limited, gone) instead of a blanket bad-gateway.
export class UpstreamStatusError extends Error {
  constructor(readonly status: number) {
    super(`target responded with status ${status}`);
    this.name = 'UpstreamStatusError';
  }
}

// Rate-limit and transient upstream/proxy statuses worth retrying.
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

export type ScrapeOptions = {
  retries?: number;
  backoffMs?: (attempt: number) => number;
};

// Exponential backoff with jitter, capped at 8s.
const defaultBackoff = (attempt: number): number =>
  Math.min(8_000, 500 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 250);

const CHALLENGE_TITLES =
  /^(just a moment|attention required! \| cloudflare|verify you are human|checking your browser|access denied|client challenge|making sure you['’]re not a bot!)(?:\.{3}|…)?$/i;

type Outcome = 'ok' | 'upstream_status' | 'error';

export const scrape = async (
  targetUrl: string,
  render: PageFetcher,
  signal: AbortSignal,
  { retries = 3, backoffMs = defaultBackoff }: ScrapeOptions = {},
): Promise<LinkMetadata> => {
  const started = performance.now();
  const host = hostOf(targetUrl);
  let mode: 'fetch' | 'prerender' = 'fetch';
  let attempts = 0;
  let lastStatus = 0;

  const finish = (outcome: Outcome, extra: Record<string, unknown> = {}) => {
    const latencyMs = Math.round(performance.now() - started);

    scrapes.inc({ mode, outcome });
    scrapeDuration.observe({ mode, outcome }, latencyMs / 1000);

    const fields = {
      host,
      mode,
      attempts,
      status: lastStatus,
      outcome,
      latency_ms: latencyMs,
      ...extra,
    };

    if (outcome === 'ok') log.info('scrape', 'scraped', fields);
    else if (outcome === 'upstream_status')
      log.warn('scrape', 'target did not return 2xx', fields);
    else log.error('scrape', 'fetch failed', fields);
  };

  try {
    let retry = 0;

    for (;;) {
      signal.throwIfAborted();
      attempts++;

      const { metadata, statusCode, bytes, challenge } =
        mode === 'fetch'
          ? await runScheduledTask(httpFetchGroup, signal, () =>
              fetchHttp(targetUrl, signal),
            )
          : await render(targetUrl, signal);

      signal.throwIfAborted();
      lastStatus = statusCode;
      fetchAttempts.inc({ mode, status_class: statusClass(statusCode) });

      const blocked = challenge || CHALLENGE_TITLES.test(metadata?.title ?? '');

      if (mode === 'fetch' && (blocked || (metadata && !metadata.title))) {
        mode = 'prerender';
        continue;
      }

      if (blocked) throw new Error('target returned a challenge page');

      if (metadata) {
        const present = Object.entries(metadata)
          .filter(([, value]) => value != null)
          .map(([field]) => field);

        for (const field of present) metadataFields.inc({ field });

        finish('ok', { fields: present, html_bytes: bytes });

        return metadata;
      }

      if (RETRYABLE_STATUSES.has(statusCode) && retry < retries) {
        retry++;
        await sleep(backoffMs(retry), undefined, { signal });
        fetchRetries.inc({ status: String(statusCode) });

        continue;
      }

      finish('upstream_status');

      throw new UpstreamStatusError(statusCode);
    }
  } catch (error) {
    if (!(error instanceof UpstreamStatusError)) finish('error', { error });
    throw error;
  }
};
