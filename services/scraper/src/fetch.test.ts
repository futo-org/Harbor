import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createHostThrottle } from './fetch.js';

describe('createHostThrottle', () => {
  test('paces successive requests to the same host', async () => {
    const throttle = createHostThrottle(60);
    const start = Date.now();

    await throttle('a.com');
    await throttle('a.com');
    await throttle('a.com');
    assert.ok(Date.now() - start >= 110, 'three calls span ~2 intervals');
  });

  test('does not pace across different hosts', async () => {
    const throttle = createHostThrottle(60);
    const start = Date.now();

    await throttle('a.com');
    await throttle('b.com');
    await throttle('c.com');
    assert.ok(Date.now() - start < 40);
  });

  test('is disabled at interval 0', async () => {
    const throttle = createHostThrottle(0);
    const start = Date.now();

    for (let i = 0; i < 5; i++) await throttle('a.com');

    assert.ok(Date.now() - start < 20);
  });
});
