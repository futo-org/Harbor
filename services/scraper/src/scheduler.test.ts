import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  chromiumRenderGroup,
  httpFetchGroup,
  imageDownloadGroup,
  scheduler,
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
      const task = scheduler.addSingleTask({
        groups: [group],
        generator: async () => {
          started[workload]++;
        },
      });

      jobs.push(task.promise());
    }
  }

  assert.deepEqual(started, { renders: 1, fetches: 4, images: 4 });

  await Promise.all(jobs);

  assert.deepEqual(started, { renders: 40, fetches: 40, images: 40 });
});
