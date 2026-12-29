import { once } from 'node:events';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { finished } from 'node:stream/promises';
import { type Fields, log } from '@polycentric/service-log';
import {
  httpDuration,
  httpInFlight,
  httpRequests,
  imageBytes,
  imageDuration,
  imageFetches,
  register,
} from './metrics.js';
import { type LinkMetadata, UpstreamStatusError } from './scrape.js';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
// Match the Rust HTTP client's timeout across all attempts.
export const REQUEST_TIMEOUT_MS = 5_000;

type ScrapeUrl = (url: string, signal: AbortSignal) => Promise<LinkMetadata>;

const KNOWN_PATHS = ['/health', '/scrape', '/image', '/metrics'];

const sendJson = (res: ServerResponse, status: number, body: unknown): void => {
  if (res.writableEnded || res.destroyed) return;

  if (res.headersSent) {
    res.destroy();
    return;
  }

  res.removeHeader('cache-control');
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

export const isValidHttpUrl = (target: string): boolean => {
  try {
    const { protocol } = new URL(target);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

// Per-request fields the handlers add to; emitted as the `target:access` line.
type RequestContext = Fields;

const handleScrape = async (
  target: string,
  res: ServerResponse,
  ctx: RequestContext,
  signal: AbortSignal,
  scrapeUrl: ScrapeUrl,
): Promise<void> => {
  if (!isValidHttpUrl(target)) {
    ctx.outcome = 'invalid_url';
    sendJson(res, 400, { error: 'url must be http or https' });
    return;
  }

  try {
    const meta = await scrapeUrl(target, signal);

    if (signal.aborted) return;

    ctx.outcome = 'ok';
    sendJson(res, 200, meta);
  } catch (error) {
    if (signal.aborted) return;

    if (
      error instanceof UpstreamStatusError &&
      error.status >= 400 &&
      error.status <= 599
    ) {
      ctx.outcome = 'upstream_status';
      ctx.upstream_status = error.status;
      sendJson(res, error.status, {
        error: `target responded with status ${error.status}`,
      });

      return;
    }

    ctx.outcome = 'error';
    ctx.error = error;
    sendJson(res, 502, { error: 'failed to scrape url' });
  }
};

const handleImage = async (
  target: string,
  res: ServerResponse,
  ctx: RequestContext,
  signal: AbortSignal,
): Promise<void> => {
  if (!isValidHttpUrl(target)) {
    ctx.outcome = 'invalid_url';
    sendJson(res, 400, { error: 'url must be http or https' });
    return;
  }

  const started = performance.now();

  try {
    await streamImage(target, res, ctx, signal);
  } catch (error) {
    if (signal.aborted) {
      ctx.outcome ??= 'cancelled';
    } else {
      ctx.outcome = 'error';
      ctx.error = error;
      sendJson(res, 502, { error: 'failed to fetch image' });
    }
  } finally {
    const outcome = String(ctx.outcome);
    imageFetches.inc({ outcome });
    imageDuration.observe({ outcome }, (performance.now() - started) / 1000);
  }
};

const streamImage = async (
  target: string,
  res: ServerResponse,
  ctx: RequestContext,
  signal: AbortSignal,
) => {
  const upstream = await fetch(target, { signal });

  ctx.upstream_status = upstream.status;

  if (!upstream.ok) {
    await upstream.body?.cancel();
    ctx.outcome = 'upstream_status';
    sendJson(res, 502, { error: `upstream returned ${upstream.status}` });

    return;
  }

  const contentType = upstream.headers.get('content-type') ?? '';

  ctx.content_type = contentType;

  if (!contentType.startsWith('image/')) {
    await upstream.body?.cancel();
    ctx.outcome = 'not_image';
    sendJson(res, 415, { error: 'not an image' });

    return;
  }

  if (Number(upstream.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES) {
    await upstream.body?.cancel();
    ctx.outcome = 'too_large';
    sendJson(res, 413, { error: 'image too large' });

    return;
  }

  res.setHeader('content-type', contentType);
  res.setHeader('cache-control', 'public, max-age=86400');

  let total = 0;

  if (upstream.body) {
    for await (const chunk of upstream.body) {
      // Content-Length can be missing, incorrect or smaller than the decoded image.
      total += chunk.byteLength;

      if (total > MAX_IMAGE_BYTES) {
        ctx.outcome = 'too_large';
        sendJson(res, 413, { error: 'image too large' });
        return;
      }

      if (!res.write(chunk)) await once(res, 'drain', { signal });
    }
  }

  ctx.bytes = total;
  ctx.outcome = 'ok';
  res.end();
  await finished(res, { cleanup: true });
  imageBytes.observe(total);
};

// Internal-only HTTP API the polycentric server calls. `scrapeUrl` is injected
// so it can be driven without a real browser. Must not be exposed publicly (it
// fetches arbitrary URLs; SSRF is bounded at the network egress layer).
export const buildServer = (scrapeUrl: ScrapeUrl): Server =>
  createServer((req: IncomingMessage, res: ServerResponse) => {
    const started = performance.now();
    const { pathname, searchParams } = new URL(
      req.url ?? '/',
      'http://localhost',
    );
    const path = KNOWN_PATHS.includes(pathname) ? pathname : 'other';
    const target = searchParams.get('url');
    const ctx: RequestContext = { method: req.method, path: pathname };

    if (target) ctx.host = hostOf(target);

    httpInFlight.inc({ path });
    res.once('close', () => {
      const latencyMs = Math.round(performance.now() - started);
      const status = res.writableFinished ? res.statusCode : 499;

      httpInFlight.dec({ path });
      httpRequests.inc({ path, status });
      httpDuration.observe({ path }, latencyMs / 1000);

      // Probes and scrapes are noisy at INFO; failures always surface.
      const quiet = pathname === '/health' || pathname === '/metrics';
      const fields = { ...ctx, status, latency_ms: latencyMs };

      if (status >= 500) log.error('access', 'request failed', fields);
      else if (status >= 400) log.warn('access', 'request rejected', fields);
      else if (!quiet) log.info('access', 'request', fields);
      else log.debug('access', 'request', fields);
    });

    if (req.method !== 'GET') {
      sendJson(res, 404, { error: 'not found' });
      return;
    }

    if (pathname === '/health') {
      sendJson(res, 200, { status: 'ok' });
      return;
    }

    if (pathname === '/metrics') {
      void register.metrics().then(
        (body) => {
          res.writeHead(200, { 'content-type': register.contentType });
          res.end(body);
        },
        () => {
          res.writeHead(500);
          res.end();
        },
      );
      return;
    }

    if (pathname === '/scrape' || pathname === '/image') {
      if (!target) {
        ctx.outcome = 'missing_url';
        sendJson(res, 400, { error: 'missing url parameter' });
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => {
        if (res.writableEnded) {
          res.destroy();
          return;
        }

        ctx.outcome = 'timeout';
        controller.abort();
        sendJson(res, 504, { error: 'request timed out' });
      }, REQUEST_TIMEOUT_MS);

      res.once('close', () => {
        clearTimeout(timeout);
        if (!res.writableFinished) controller.abort();
      });

      if (pathname === '/scrape') {
        void handleScrape(target, res, ctx, controller.signal, scrapeUrl);
      } else {
        void handleImage(target, res, ctx, controller.signal);
      }

      return;
    }

    sendJson(res, 404, { error: 'not found' });
  });

export const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return 'invalid';
  }
};
