// Waits until no staging deploy of the pushed release branch is queued or running, so each
// chart's `staging` tag is the one this push leaves it at. A deploy that
// failed leaves its tag where it was.
// Env: GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_REF (set by Forgejo).

import { readdirSync } from 'node:fs';

const TIMEOUT_MS = 45 * 60 * 1000;
const POLL_MS = 10 * 1000;
const FINAL = ['success', 'failure', 'cancelled', 'skipped'];

const env = process.env;
// harbor-server's deploy is deploy-server.yml.
const workflows = readdirSync('deploy/charts').map(
  (chart) => `deploy-${chart.replace(/^harbor-/, '')}.yml`,
);

// A workflow's deploys run one at a time in push order (its concurrency
// group), so once the latest is done, so are the ones before it.
async function latestRun(workflow) {
  const response = await fetch(
    `${env.GITHUB_SERVER_URL}/api/v1/repos/${env.GITHUB_REPOSITORY}/actions/runs?workflow_id=${workflow}&ref=${env.GITHUB_REF}&event=push&limit=1&page=1`,
  );
  if (!response.ok) throw new Error(`${workflow}: HTTP ${response.status}`);
  return (await response.json()).workflow_runs[0];
}

const deadline = Date.now() + TIMEOUT_MS;
let last;
for (;;) {
  let state;
  try {
    const runs = (await Promise.all(workflows.map(latestRun))).filter(Boolean);
    const pending = runs.filter((run) => !FINAL.includes(run.status));
    for (const run of runs.filter((r) => r.status === 'failure')) {
      console.log(`${run.workflow_id} failed: ${run.html_url}`);
    }
    if (pending.length === 0) break;
    state = pending
      .map((run) => `${run.workflow_id}: ${run.status}`)
      .join(', ');
  } catch (error) {
    state = `runs API: ${error.message}`;
  }
  if (state !== last) console.log(state);
  last = state;
  if (Date.now() > deadline) throw new Error(`Timed out waiting: ${state}`);
  await new Promise((resolve) => setTimeout(resolve, POLL_MS));
}
console.log('Staging deploys are done');
