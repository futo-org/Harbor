import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { httpFetchGroup } from './scheduler.js';
import { scrape, UpstreamStatusError } from './scrape.js';

test('limits a burst of 40 scrapes to four simultaneous HTTP downloads', async (t) => {
  let active = 0;
  let peak = 0;
  const url = await serve(t, (_, res) => {
    active++;
    peak = Math.max(peak, active);
    res.write('<title>');
    setTimeout(() => {
      active--;
      res.end('Complete</title>');
    }, 10);
  });
  const previews = await Promise.all(
    Array.from({ length: 40 }, () =>
      scrape(url, unexpectedRender, AbortSignal.timeout(5_000)),
    ),
  );

  assert.equal(peak, 4);
  assert.ok(previews.every(({ title }) => title === 'Complete'));
});

test('fetches Open Graph tags on a custom element page without rendering', async (t) => {
  const url = await serve(t, (req, res) => {
    assert.match(req.headers['user-agent'] ?? '', /facebookexternalhit/);
    res.setHeader('x-large', 'a'.repeat(20 * 1024));
    res.end(`<!doctype html><html><head>
      <meta property="og:title" content="Never Gonna Give You Up">
      <meta property="og:description" content="The official video">
      <meta property="og:image" content="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg">
      <meta property="og:url" content="https://www.youtube.com/watch?v=dQw4w9WgXcQ">
    </head><body><my-player></my-player></body></html>`);
  });
  const meta = await scrape(url, unexpectedRender, t.signal);

  assert.equal(meta.title, 'Never Gonna Give You Up');
  assert.equal(meta.description, 'The official video');
  assert.equal(meta.image, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  assert.equal(meta.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
});

test('follows relative redirects, preserves fragments and decodes the target charset', async (t) => {
  const url = await serve(t, (req, res) => {
    if (req.url === '/') {
      res.writeHead(302, { location: '/page?x=1' });
      res.end();
      return;
    }

    assert.equal(req.url, '/page?x=1');
    res.setHeader('content-type', 'text/html; charset="windows-1252"');
    res.end(Buffer.from('<title>Café</title>', 'latin1'));
  });
  const meta = await scrape(`${url}/#post`, unexpectedRender, t.signal);

  assert.equal(meta.title, 'Café');
  assert.equal(meta.url, `${url}/page?x=1#post`);
  assert.equal(meta.description, undefined);
  assert.equal(meta.image, undefined);
});

test('bounds redirect loops and rejects non-web redirects', async (t) => {
  const url = await serve(t, (req, res) => {
    res.writeHead(301, {
      location: req.url === '/loop' ? '/loop' : 'data:text/html,test',
    });
    res.end();
  });

  await assert.rejects(
    scrape(`${url}/loop`, unexpectedRender, t.signal),
    /too many redirects/,
  );
  await assert.rejects(
    scrape(url, unexpectedRender, t.signal),
    /http or https/,
  );
});

test('caps the decompressed document even when the wire payload is small', async (t) => {
  const compressed = gzipSync(Buffer.alloc(4 * 1024 * 1024 + 1, 32));
  const url = await serve(t, (_, res) => {
    res.setHeader('content-encoding', 'gzip');
    res.end(compressed);
  });

  await assert.rejects(
    scrape(url, unexpectedRender, t.signal),
    /document too large/,
  );
});

test('media links use the filename without downloading the whole file', async (t) => {
  const url = await serve(t, (_, res) => {
    res.setHeader('content-type', 'video/mp4');
    res.write('partial');
  });
  const meta = await scrape(
    `${url}/video.mp4?token=123`,
    unexpectedRender,
    AbortSignal.timeout(2000),
  );

  assert.equal(meta.title, 'video.mp4');
  assert.equal(meta.description, undefined);
  assert.equal(meta.image, undefined);
});

test('reads embedded PDF metadata and falls back to the filename for unreadable PDFs', async (t) => {
  const url = await serve(t, (req, res) => {
    res.setHeader('content-type', 'application/pdf');
    res.end(
      req.url === '/bad.pdf'
        ? 'broken'
        : `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] >> endobj
4 0 obj << /Title (A sample document) >> endobj
trailer << /Root 1 0 R /Info 4 0 R /Size 5 >>
%%EOF`,
    );
  });

  assert.equal(
    (await scrape(`${url}/paper.pdf`, unexpectedRender, t.signal)).title,
    'A sample document',
  );

  const fallback = await scrape(`${url}/bad.pdf`, unexpectedRender, t.signal);

  assert.equal(fallback.title, 'bad.pdf');
  assert.equal(fallback.description, undefined);
  assert.equal(fallback.image, undefined);
});

test('releases the HTTP slot before rendering a missing title or challenge', async (t) => {
  const url = await serve(t, (req, res) => {
    if (req.url === '/blocked')
      res.writeHead(403, { 'cf-mitigated': 'challenge' });

    res.end(
      req.url === '/interstitial'
        ? '<title>Just a moment...</title>'
        : '<html></html>',
    );
  });

  for (const path of ['/', '/blocked', '/interstitial']) {
    const meta = await scrape(
      url + path,
      async () => {
        assert.equal(httpFetchGroup.activePromiseCount, 0);
        return { statusCode: 200, metadata: { title: 'Rendered' } };
      },
      t.signal,
    );
    assert.equal(meta.title, 'Rendered');
  }

  await assert.rejects(
    scrape(
      url,
      async () => ({
        statusCode: 200,
        metadata: { title: 'Access Denied' },
      }),
      t.signal,
    ),
    /challenge/,
  );
});

test('retries challenge titles in Chromium and rejects a second challenge', async (t) => {
  const url = await serve(t, (_, res) => {
    res.end('<title>Client Challenge</title>');
  });

  await assert.rejects(
    scrape(
      url,
      async () => ({
        statusCode: 200,
        metadata: { title: 'Making sure you’re not a bot!' },
      }),
      t.signal,
    ),
    /challenge/,
  );
});

test('propagates a 404 without retrying or rendering', async (t) => {
  let calls = 0;
  const url = await serve(t, (_, res) => {
    calls++;
    res.writeHead(404);
    res.end('<title>Not found</title>');
  });

  await assert.rejects(
    scrape(url, unexpectedRender, t.signal),
    (e: unknown) => e instanceof UpstreamStatusError && e.status === 404,
  );
  assert.equal(calls, 1);
});

test('retries a 429 after releasing the slot, up to the configured limit', async (t) => {
  let calls = 0;
  const url = await serve(t, (_, res) => {
    calls++;
    res.writeHead(calls === 3 ? 200 : 429);
    res.end('<title>Recovered</title>');
  });
  const options = {
    retries: 2,
    backoffMs: () => {
      assert.equal(httpFetchGroup.activePromiseCount, 0);
      return 0;
    },
  };

  assert.equal(
    (await scrape(url, unexpectedRender, t.signal, options)).title,
    'Recovered',
  );
  assert.equal(calls, 3);
  await assert.rejects(scrape(url, unexpectedRender, t.signal, options), {
    status: 429,
  });
  assert.equal(calls, 6);
});

test('cancels a pending retry during backoff', async (t) => {
  const controller = new AbortController();
  let attempts = 0;
  const url = await serve(t, (_, res) => {
    attempts++;
    res.writeHead(429);
    res.end();
  });
  const result = scrape(url, unexpectedRender, controller.signal, {
    backoffMs: () => {
      queueMicrotask(() => controller.abort());
      return 10_000;
    },
  });

  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(attempts, 1);
});

const unexpectedRender = async (): Promise<never> =>
  assert.fail('unexpected browser render');

const serve = async (t: TestContext, handler: RequestListener) => {
  const server = createServer(handler);

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });

  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};
