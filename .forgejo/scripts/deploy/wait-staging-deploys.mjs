// Waits until no staging deploy of the pushed release branch is queued or
// running, so each chart's `staging` tag is where this push leaves it.
//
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
const deadline = Date.now() + TIMEOUT_MS;
let pending = await pendingDeploys();

while (pending.length > 0) {
  if (Date.now() > deadline) throw new Error(`Timed out on ${pending}`);

  console.log(`Waiting for ${pending.join(', ')}`);
  await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  pending = await pendingDeploys();
}

console.log('Staging deploys are done');

async function pendingDeploys() {
  const runs = await Promise.all(workflows.map(latestRun));

  return runs
    .filter((run) => run && !FINAL.includes(run.status))
    .map((run) => run.workflow_id);
}

// A workflow's deploys run in push order, so its latest run is its last.
async function latestRun(workflow) {
  const res = await fetch(
    `${env.GITHUB_SERVER_URL}/api/v1/repos/${env.GITHUB_REPOSITORY}/actions/runs?workflow_id=${workflow}&ref=${env.GITHUB_REF}&event=push&limit=1&page=1`,
  );

  if (!res.ok) throw new Error(`${workflow}: HTTP ${res.status}`);

  return (await res.json()).workflow_runs[0];
}
