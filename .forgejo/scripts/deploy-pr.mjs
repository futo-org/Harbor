// Opens or updates the production deploy pull request in harbor-infra
// (`deploy/production`): every production chart pinned to the version staging
// runs, with the commits that brings as its description. Merging it deploys.
//
//   node deploy-pr.mjs [--dry-run]
//
// Run where staging is known good, on a full checkout.
// Env: what forgejo-helpers.mjs needs, INFRA_REPO (default
// harbor/harbor-infra), REGISTRY.

import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { commitsIn, developerChangelog } from './commit-log.mjs';
import {
  commitAsBot,
  ensurePullRequest,
  git,
  gitAsBot,
  remoteOf,
} from './forgejo-helpers.mjs';
import { chartAt } from './registry-helpers.mjs';

const INFRA_REPO = process.env.INFRA_REPO || 'harbor/harbor-infra';
const INFRA_BRANCH = 'master';
const PROD_APPS = 'kubernetes/apps/prod';
// The chart tag an app's Flux Kustomization patches into its OCIRepository.
const CHART_TAG = /(\n +ref:\n +tag: )(\S+)/;

const dryRun = process.argv.includes('--dry-run');
const charts = readdirSync('deploy/charts');

const infra = mkdtempSync(path.join(tmpdir(), 'harbor-infra-'));
gitAsBot(
  '.',
  'clone',
  '--depth=1',
  `--branch=${INFRA_BRANCH}`,
  remoteOf(INFRA_REPO),
  infra,
);

const changes = [];
for (const app of readdirSync(path.join(infra, PROD_APPS))) {
  const file = `${PROD_APPS}/${app}/${app}.yaml`;
  let manifest;
  try {
    manifest = readFileSync(path.join(infra, file), 'utf8');
  } catch {
    continue;
  }
  const base = manifest.match(/^ +path: \.\/(\S+)$/m)?.[1];
  if (!base) continue;
  let source;
  try {
    source = readFileSync(path.join(infra, base, 'ocirepository.yaml'), 'utf8');
  } catch {
    continue;
  }
  const chart = source.match(/^ +url: oci:\/\/.*\/charts\/(\S+)$/m)?.[1];
  if (!charts.includes(chart)) continue;

  const pinned = manifest.match(CHART_TAG)?.[2];
  if (!pinned) throw new Error(`${file} does not patch its chart tag`);
  const [staging, production] = await Promise.all([
    chartAt(chart, 'staging'),
    chartAt(chart, pinned),
  ]);
  if (!staging) throw new Error(`${chart} has no staging chart`);
  if (pinned === staging.version) continue;

  writeFileSync(
    path.join(infra, file),
    manifest.replace(CHART_TAG, `$1${staging.version}`),
  );
  changes.push({ app, file, from: production, to: staging, pinned });
}

if (changes.length === 0) {
  console.log('Production runs what staging runs');
  process.exit(0);
}

// What staging's charts have that the oldest of production's does not.
const running = changes.map((c) => c.from?.commit).filter(Boolean);
const commits =
  running.length > 0
    ? commitsIn(
        ...changes.map((c) => c.to.commit),
        `^${git('.', 'merge-base', '--octopus', ...running).trim()}`,
      )
    : [];

const short = (commit) => commit?.slice(0, 8) ?? 'unknown';
const head = git('.', 'rev-parse', 'HEAD').trim();
const title = `Deploy harbor ${short(head)} to production`;
const rows = changes
  .map(
    (c) =>
      `| \`${c.app}\` | \`${c.pinned}\` (${short(c.from?.commit)}) | \`${c.to.version}\` (${short(c.to.commit)}) |`,
  )
  .join('\n');
const body = `Pins production to what staging runs. Merging deploys it; reverting the merge rolls it back.

| App | Now | To |
| --- | --- | --- |
${rows}

## Changes

${developerChangelog(commits) || 'No commits found.'}
`;

console.log(`${title}\n\n${body}`);
if (dryRun) process.exit(0);

const DEPLOY_BRANCH = 'deploy/production';
git(infra, 'checkout', '-B', DEPLOY_BRANCH);
await commitAsBot(
  infra,
  changes.map((c) => c.file),
  title,
);
gitAsBot(
  infra,
  'push',
  '--force',
  remoteOf(INFRA_REPO),
  `HEAD:refs/heads/${DEPLOY_BRANCH}`,
);
await ensurePullRequest({
  repo: INFRA_REPO,
  base: INFRA_BRANCH,
  head: DEPLOY_BRANCH,
  title,
  body,
  update: true,
});
