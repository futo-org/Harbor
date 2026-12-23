import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import {
  chromiumRenderGroup,
  httpFetchGroup,
  imageDownloadGroup,
  runScheduledTask,
} from './scheduler.js';

test('a backlog in one workload leaves the other workloads their full capacity', async () => {
  const started = { renders: 0, fetches: 0, images: 0 };
  const jobs = [];

  for (const [workload, group] of [
    ['renders', chromiumRenderGroup],
    ['fetches', httpFetchGroup],
    ['images', imageDownloadGroup],
  ] as const) {
    for (let i = 0; i < 40; i++) {
      jobs.push(
        runScheduledTask(group, new AbortController().signal, async () => {
          started[workload]++;
        }),
      );
    }
  }

  assert.deepEqual(started, { renders: 1, fetches: 4, images: 4 });

  await Promise.all(jobs);

  assert.deepEqual(started, { renders: 40, fetches: 40, images: 40 });
});

test('cancellation removes waiting renders and keeps the slot until cleanup finishes', async ({
  signal,
}) => {
  const active = new AbortController();
  const waiting = new AbortController();
  const cleanup = new EventTarget();
  const first = runScheduledTask(
    chromiumRenderGroup,
    active.signal,
    async () => {
      await once(active.signal, 'abort');
      await once(cleanup, 'done');
    },
  );
  const second = runScheduledTask(
    chromiumRenderGroup,
    waiting.signal,
    async () => {
      assert.fail('cancelled render started');
    },
  );
  let started = false;
  const third = runScheduledTask(chromiumRenderGroup, signal, async () => {
    started = true;
  });

  active.abort();
  waiting.abort();
  await assert.rejects(second, { name: 'AbortError' });
  assert.equal(started, false);
  cleanup.dispatchEvent(new Event('done'));
  await assert.rejects(first, { name: 'AbortError' });
  await third;
  assert.equal(started, true);
});
