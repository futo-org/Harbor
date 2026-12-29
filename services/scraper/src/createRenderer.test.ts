import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createRenderer } from './createRenderer.js';
import { browserContexts } from './metrics.js';

test('LOCAL: renders isolated previews with scripts and data while blocking heavy resources', {
  skip: process.env.SCRAPER_INTEGRATION !== '1',
  timeout: 15_000,
}, async (t) => {
  const requests = new Set<string>();
  let peakContexts = 0;
  const server = createServer(async (req, res) => {
    requests.add(req.url ?? '');
    peakContexts = Math.max(
      peakContexts,
      (await browserContexts.get()).values[0].value,
    );

    if (req.url === '/script.js') {
      res.setHeader('content-type', 'text/javascript');
      res.end(`fetch('/data').then(r => r.text()).then(title => {
        document.title = localStorage.seen || title;
        localStorage.seen = 'Leaked state';
      })`);
    } else if (req.url === '/data') {
      res.end('Dynamic title');
    } else if (req.url === '/redirect') {
      res.end('<script>location.replace("/missing")</script>');
    } else if (req.url === '/') {
      res.setHeader('content-type', 'text/html');
      res.end(`<link rel="stylesheet" href="/style.css">
        <meta property="og:image" content="https://example.com/image.jpg">
        <img src="/image.jpg"><script src="/script.js"></script>`);
    } else {
      res.writeHead(404);
      res.end();
    }
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
  });

  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

  for (const blockResources of [false, true]) {
    requests.clear();

    const { render, close } = createRenderer({ blockResources });

    try {
      const previews = await Promise.all([
        render(url, t.signal),
        render(url, t.signal),
      ]);

      for (const { metadata } of previews) {
        assert.equal(metadata?.title, 'Dynamic title');
        assert.equal(metadata.image, 'https://example.com/image.jpg');
      }

      assert.equal(requests.has('/image.jpg'), !blockResources);
      assert.equal(requests.has('/style.css'), !blockResources);
      assert.equal(peakContexts, 1);

      const missing = await render(`${url}redirect`, t.signal);

      assert.equal(missing.statusCode, 404);
      assert.equal(missing.metadata, undefined);
      assert.equal((await browserContexts.get()).values[0].value, 0);
    } finally {
      await close();
    }
  }
});
