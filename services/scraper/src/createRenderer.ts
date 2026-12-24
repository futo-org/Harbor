import { log } from '@polycentric/service-log';
import {
  type Browser,
  type HTTPResponse,
  launch,
  TimeoutError,
} from 'puppeteer';
import { extractMetadata } from './extractMetadata.js';
import { CRAWLER_USER_AGENT } from './fetchHttp.js';
import { browserContexts } from './metrics.js';
import { chromiumRenderGroup, runScheduledTask } from './scheduler.js';
import type { PageFetcher } from './scrape.js';
import { REQUEST_TIMEOUT_MS } from './server.js';

// Some sites serve an unsupported-browser page to HeadlessChrome.
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BLOCKED_RESOURCES = new Set(['image', 'font', 'media', 'stylesheet']);
const NETWORK_IDLE_MS = 250;
const MAX_NETWORK_WAIT_MS = 1_000;

export const createRenderer = ({ blockResources = true } = {}) => {
  let browser: Promise<Browser> | undefined;

  const getBrowser = () => {
    if (browser) return browser;

    browser = launch({
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        `--user-agent=${BROWSER_USER_AGENT}`,
      ],
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
      timeout: REQUEST_TIMEOUT_MS,
      protocolTimeout: REQUEST_TIMEOUT_MS,
    });
    void browser.then(
      (instance) => {
        log.info('browser', 'chromium launched', {
          pid: instance.process()?.pid,
        });
        instance.once('disconnected', () => {
          browser = undefined;
        });
      },
      (error) => {
        browser = undefined;
        log.error('browser', 'chromium launch failed', { error });
      },
    );

    return browser;
  };

  // Warm up without making HTTP previews wait for Chromium.
  void getBrowser();

  const render: PageFetcher = async (targetUrl, signal) => {
    let instance: Browser | undefined;
    const schedule = () =>
      runScheduledTask(chromiumRenderGroup, signal, async () => {
        instance = await getBrowser();
        signal.throwIfAborted();
        return renderPage(instance, targetUrl, signal, blockResources);
      });

    try {
      return await schedule();
    } catch (error) {
      if (!instance || instance.connected || signal.aborted) throw error;
      // Requeue once behind waiting renders so a crashing page cannot monopolize the slot.
      return schedule();
    }
  };

  const close = async () => {
    const instance = await browser;
    await instance?.close();
  };

  return { render, close };
};

const renderPage = async (
  browser: Browser,
  targetUrl: string,
  signal: AbortSignal,
  blockResources: boolean,
) => {
  const context = await browser.createBrowserContext();

  browserContexts.inc();

  let closing: Promise<void> | undefined;
  const closeContext = () => {
    closing ??= context.close().catch((error) => {
      if (browser.connected) {
        log.error('browser', 'failed to close context', { error });
        browser.process()?.kill('SIGKILL');
      }
    });
  };

  signal.addEventListener('abort', closeContext);

  try {
    signal.throwIfAborted();

    const page = await context.newPage();

    // Keep the browser identity in JS, but request crawler previews over HTTP.
    await page.setExtraHTTPHeaders({ 'user-agent': CRAWLER_USER_AGENT });

    if (blockResources) {
      await page.setRequestInterception(true);
      page.on('request', (request) =>
        BLOCKED_RESOURCES.has(request.resourceType())
          ? request.abort()
          : request.continue(),
      );
    }

    // A script can navigate again after goto resolves.
    let response: HTTPResponse | undefined;

    page.on('response', (res) => {
      if (
        res.request().isNavigationRequest() &&
        res.frame() === page.mainFrame()
      ) {
        response = res;
      }
    });

    const initial = await page.goto(targetUrl, {
      waitUntil: 'domcontentloaded',
      signal,
    });
    if (!initial) throw new Error('navigation returned no response');

    if (!initial.ok()) return { statusCode: initial.status() };

    try {
      await page.waitForNetworkIdle({
        idleTime: NETWORK_IDLE_MS,
        timeout: MAX_NETWORK_WAIT_MS,
        signal,
      });
    } catch (error) {
      if (!(error instanceof TimeoutError)) throw error;
    }

    await page.waitForSelector('head', { signal });

    const final = response ?? initial;
    const statusCode = final.status();

    if (!final.ok()) return { statusCode };

    if (final.headers()['cf-mitigated'] === 'challenge')
      return { statusCode, challenge: true };

    const html = await page.content();
    const metadata = await extractMetadata({ html, url: page.url() });

    return { statusCode, metadata, bytes: Buffer.byteLength(html) };
  } finally {
    signal.removeEventListener('abort', closeContext);
    closeContext();
    await closing;
    browserContexts.dec();
  }
};
