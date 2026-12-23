import { setTimeout as sleep } from 'node:timers/promises';
import { log } from '@polycentric/service-log';
import createBrowserless from 'browserless';
import getHTML from 'html-get';
import { extractMetadata } from './extractMetadata.js';
import { CRAWLER_USER_AGENT } from './fetchHttp.js';
import { browserContexts, throttleWait } from './metrics.js';
import type { PageFetcher } from './scrape.js';
import { hostOf } from './server.js';

// Browser identity for the prerender path (JS-rendered pages). Chromium's
// default HeadlessChrome UA trips some "unsupported browser" gates.
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Minimum spacing between requests to the same host; 0 disables it. Set it for
// bulk runs so a single platform is not burst into rate-limiting us.
const HOST_MIN_INTERVAL_MS = Number(
  process.env.SCRAPER_HOST_MIN_INTERVAL_MS ?? 0,
);

// Guarantees at least `intervalMs` between requests to the same host while
// letting different hosts run concurrently. Slots are reserved synchronously,
// so it paces correctly under many concurrent callers.
export const createHostThrottle = (intervalMs: number) => {
  const nextFreeAt = new Map<string, number>();
  return async (host: string, signal?: AbortSignal): Promise<void> => {
    if (intervalMs <= 0) {
      return;
    }

    const now = Date.now();
    const start = Math.max(now, nextFreeAt.get(host) ?? 0);

    nextFreeAt.set(host, start + intervalMs);
    throttleWait.observe((start - now) / 1000);

    if (start > now) {
      await sleep(start - now, undefined, { signal });
    }
  };
};

export const createBrowserlessFetcher = async (): Promise<{
  render: PageFetcher;
  close: () => Promise<void>;
}> => {
  // Passing `args` replaces browserless's defaults, so re-add the sandbox flags
  // it would otherwise supply (needed to launch as non-root in a container).
  const factory = await createBrowserless({
    launchOpts: {
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        `--user-agent=${BROWSER_USER_AGENT}`,
      ],
    },
  });

  log.info('browser', 'chromium launched', {
    executable: process.env.PUPPETEER_EXECUTABLE_PATH ?? 'bundled',
    host_min_interval_ms: HOST_MIN_INTERVAL_MS,
  });

  const throttle = createHostThrottle(HOST_MIN_INTERVAL_MS);

  const render: PageFetcher = async (targetUrl, signal) => {
    await throttle(hostOf(targetUrl), signal);
    signal.throwIfAborted();

    const context = factory.createContext();

    browserContexts.inc();

    try {
      const request = getHTML(targetUrl, {
        getBrowserless: () => context,
        headers: { 'user-agent': CRAWLER_USER_AGENT },
        getMode: () => 'prerender',
        // YouTube sends ~18 KB of headers, above Node's 16 KB default.
        gotOpts: { maxHeaderSize: 64 * 1024 },
      });
      const cancel = () => request.cancel();

      signal.addEventListener('abort', cancel);

      const { html, url, statusCode } = await request.finally(() =>
        signal.removeEventListener('abort', cancel),
      );

      if (!statusCode || statusCode < 200 || statusCode >= 300) {
        return { statusCode: statusCode ?? 0 };
      }

      const metadata = await extractMetadata({ html, url: url ?? targetUrl });

      return { metadata, statusCode, bytes: html.length };
    } finally {
      await context
        .then((browser) => browser.destroyContext())
        .finally(() => browserContexts.dec());
    }
  };

  const close = async (): Promise<void> => {
    log.info('browser', 'closing chromium');
    await factory.close();
  };

  return { render, close };
};
