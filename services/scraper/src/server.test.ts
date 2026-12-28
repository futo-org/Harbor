import assert from 'node:assert/strict';
import { once } from 'node:events';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { httpInFlight } from './metrics.js';
import { chromiumRenderGroup, runScheduledTask } from './scheduler.js';
import { type LinkMetadata, UpstreamStatusError } from './scrape.js';
import { buildServer, hostOf, isValidHttpUrl } from './server.js';

const listen = async (
  server: Server,
): Promise<{ base: string; close: () => Promise<void> }> => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const { port } = server.address() as AddressInfo;

  return {
    base: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
};

describe('isValidHttpUrl', () => {
  test('accepts http(s) only', () => {
    assert.ok(isValidHttpUrl('http://a.com'));
    assert.ok(isValidHttpUrl('https://a.com/x?y=1'));
    assert.equal(isValidHttpUrl('ftp://a.com'), false);
    assert.equal(isValidHttpUrl('file:///etc/passwd'), false);
    assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
    assert.equal(isValidHttpUrl('not a url'), false);
  });
});

describe('server /scrape + /health', () => {
  let base: string;
  let close: () => Promise<void>;
  const scraped: LinkMetadata = {
    title: 'T',
    description: 'D',
    image: 'https://img/x.jpg',
    url: 'https://x',
  };

  before(async () => {
    const server = buildServer(async (url) => {
      if (url.includes('boom')) throw new Error('scrape blew up');
      if (url.includes('ratelimited')) throw new UpstreamStatusError(429);
      return scraped;
    });
    ({ base, close } = await listen(server));
  });
  after(() => close());

  const scrape = (url: string) =>
    fetch(`${base}/scrape?url=${encodeURIComponent(url)}`);

  test('GET /health -> 200 ok', async () => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
  });

  test('returns the extracted metadata', async () => {
    const res = await scrape('https://good.example/p');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), scraped);
  });

  test('missing url -> 400', async () => {
    assert.equal((await fetch(`${base}/scrape`)).status, 400);
  });

  test('non-http url -> 400', async () => {
    assert.equal((await scrape('ftp://nope')).status, 400);
  });

  test('a genuine scraper failure -> 502', async () => {
    assert.equal((await scrape('https://boom.example')).status, 502);
  });

  test('propagates the target status (429), not 502', async () => {
    assert.equal((await scrape('https://ratelimited.example')).status, 429);
  });

  test('unknown path -> 404', async () => {
    assert.equal((await fetch(`${base}/nope`)).status, 404);
  });

  test('GET /metrics exposes the scraper series', async () => {
    const res = await fetch(`${base}/metrics`);

    assert.equal(res.status, 200);

    const body = await res.text();

    for (const name of [
      'scraper_http_requests_total{',
      'scraper_http_request_duration_seconds_bucket{',
      'scraper_http_requests_in_flight{',
      'process_resident_memory_bytes{service="scraper"}',
    ]) {
      assert.ok(body.includes(name), `missing ${name}`);
    }

    assert.match(body, /scraper_http_requests_total\{[^}]*status="502"/);
  });
});

test('a scrape has five seconds including time waiting for a slot', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const cleanup = new EventTarget();
  const active = runScheduledTask(chromiumRenderGroup, t.signal, () =>
    once(cleanup, 'done'),
  );
  let started = false;
  const server = buildServer(async (_, signal) => {
    const queued = runScheduledTask(chromiumRenderGroup, signal, async () => {
      started = true;
      return { title: 'Too late' };
    });

    t.mock.timers.tick(4_999);
    signal.throwIfAborted();
    t.mock.timers.tick(1);
    cleanup.dispatchEvent(new Event('done'));

    return queued;
  });
  const { base, close } = await listen(server);

  t.after(close);

  const response = await fetch(`${base}/scrape?url=https://example.com`);

  assert.equal(response.status, 504);
  await active;
  assert.equal(started, false);
});

test('disconnecting cancels a scrape and releases its in-flight count', async (t) => {
  const client = new AbortController();
  let scrapeSignal: AbortSignal | undefined;
  const server = buildServer(async (_, signal) => {
    scrapeSignal = signal;
    client.abort();
    await once(signal, 'abort');

    return {};
  });
  const { base, close } = await listen(server);

  t.after(close);

  const disconnected = once(server, 'connection').then(([socket]) =>
    once(socket, 'close'),
  );

  await assert.rejects(
    fetch(`${base}/scrape?url=https://example.com`, { signal: client.signal }),
    { name: 'AbortError' },
  );
  await disconnected;
  assert.ok(scrapeSignal?.aborted);

  const { values } = await httpInFlight.get();

  assert.equal(
    values.find(({ labels }) => labels.path === '/scrape')?.value,
    0,
  );
});

test('streams the first image chunk and cancels upstream on disconnect', async (t) => {
  const upstream = createServer((_, res) => {
    res.writeHead(200, { 'content-type': 'image/png' });
    res.write('partial');
  });
  const image = await listen(upstream);
  const scraper = await listen(buildServer(async () => ({})));

  t.after(scraper.close);
  t.after(image.close);

  const stopped = once(upstream, 'request').then(([, res]) =>
    once(res, 'close', { signal: AbortSignal.timeout(2_000) }),
  );

  const response = await fetch(`${scraper.base}/image?url=${image.base}`);

  assert.ok(response.body);

  const reader = response.body.getReader();
  const { value } = await reader.read();

  assert.equal(new TextDecoder().decode(value), 'partial');
  await reader.cancel();
  await stopped;
});

test('starts 40 image streams without waiting for earlier ones to finish', async (t) => {
  const image = await listen(
    createServer((_, res) => {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.write('partial');
    }),
  );
  const scraper = await listen(buildServer(async () => ({})));

  t.after(scraper.close);
  t.after(image.close);

  const responses = await Promise.all(
    Array.from({ length: 40 }, () =>
      fetch(`${scraper.base}/image?url=${image.base}`),
    ),
  );

  for (const response of responses) assert.equal(response.status, 200);

  await Promise.all(responses.map((response) => response.body?.cancel()));
});

describe('server /image proxy', () => {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const OVERSIZE = 10 * 1024 * 1024 + 1;

  let base: string;
  let closeScraper: () => Promise<void>;
  let upstream: string;
  let closeUpstream: () => Promise<void>;

  before(async () => {
    const up = createServer((req: IncomingMessage, res: ServerResponse) => {
      if (req.url === '/img.png') {
        res.writeHead(200, {
          'content-type': 'image/png',
          'content-length': String(PNG.length),
        });
        res.end(PNG);
      } else if (req.url === '/page.html') {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<html></html>');
      } else if (req.url === '/huge.png') {
        res.writeHead(200, {
          'content-type': 'image/png',
          'content-length': String(OVERSIZE),
        });
        res.end(PNG);
      } else if (req.url === '/chunked.png') {
        res.writeHead(200, { 'content-type': 'image/png' });
        res.write(PNG);
        res.end(Buffer.alloc(OVERSIZE - PNG.length));
      } else {
        res.writeHead(500);
        res.end();
      }
    });

    ({ base: upstream, close: closeUpstream } = await listen(up));

    const scraper = buildServer(async () => ({
      title: undefined,
      description: undefined,
      image: undefined,
      url: undefined,
    }));

    ({ base, close: closeScraper } = await listen(scraper));
  });
  after(async () => {
    await closeScraper();
    await closeUpstream();
  });

  const image = (path: string) =>
    fetch(`${base}/image?url=${encodeURIComponent(`${upstream}${path}`)}`);

  test('proxies an image with its content-type', async () => {
    const res = await image('/img.png');

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.equal(res.headers.get('cache-control'), 'public, max-age=86400');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), PNG);
  });

  test('rejects a non-image content-type -> 415', async () => {
    assert.equal((await image('/page.html')).status, 415);
  });

  test('rejects an oversized image -> 413', async () => {
    assert.equal((await image('/huge.png')).status, 413);
  });

  test('breaks the stream when a chunked image exceeds 10 MiB', async () => {
    const res = await image('/chunked.png');
    assert.equal(res.status, 200);
    await assert.rejects(res.arrayBuffer(), TypeError);
  });

  test('maps an upstream error -> 502', async () => {
    assert.equal((await image('/boom')).status, 502);
  });

  test('rejects a non-http image url -> 400', async () => {
    const res = await fetch(
      `${base}/image?url=${encodeURIComponent('ftp://nope/x.png')}`,
    );
    assert.equal(res.status, 400);
  });
});

describe('hostOf', () => {
  test('hostOf tolerates garbage', () => {
    assert.equal(hostOf('https://a.example/x'), 'a.example');
    assert.equal(hostOf('nope'), 'invalid');
  });
});
