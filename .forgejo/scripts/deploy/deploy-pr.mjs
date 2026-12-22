// Opens or updates the production deploy pull request in harbor-infra
// (deploy/production): every production chart pinned to what staging runs.
// Needs the full history.
//
// Env: INFRA_REPO (default harbor/harbor-infra), REGISTRY, and what
// git-tools needs.

import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  commitsIn,
  developerChangelog,
} from '../../../tools/git-tools/commit-log.js';
import { botUser, putPullRequest } from '../../../tools/git-tools/forgejo.js';
import {
  asBot,
  authoredBy,
  git,
  gitIn,
  hasCommit,
  headCommit,
  remoteOf,
} from '../../../tools/git-tools/git.js';
import { chartAt } from '../registry-helpers.mjs';
import { pin, productionPins } from './lib/pins.mjs';

const INFRA_REPO = process.env.INFRA_REPO || 'harbor/harbor-infra';
const INFRA_BRANCH = 'master';
const DEPLOY_BRANCH = 'deploy/production';

const infra = mkdtempSync(path.join(tmpdir(), 'harbor-infra-'));
git(
  ...asBot,
  'clone',
  '--depth=1',
  `--branch=${INFRA_BRANCH}`,
  remoteOf(INFRA_REPO),
  infra,
);

const changes = await stagingAhead();

if (changes.length === 0) {
  console.log('Production runs what staging runs');
  process.exit(0);
}

const title = `Deploy harbor ${short(headCommit())} to production`;
const body = description();
console.log(`${title}\n\n${body}`);

if (!process.argv.includes('--dry-run')) {
  for (const change of changes) pin(infra, change, change.to.version);

  await push();
  await putPullRequest({
    repo: INFRA_REPO,
    head: DEPLOY_BRANCH,
    base: INFRA_BRANCH,
    title,
    body,
  });
}

// The pins that are not at staging's version, with both charts' details.
async function stagingAhead() {
  const pins = productionPins(infra, readdirSync('deploy/charts'));
  const compared = await Promise.all(
    pins.map(async (pinned) => ({
      ...pinned,
      from: await chartAt(pinned.chart, pinned.tag),
      to: await chartAt(pinned.chart, 'staging'),
    })),
  );
  const unbuilt = compared.find((change) => !change.to);

  if (unbuilt) throw new Error(`${unbuilt.chart} has no staging chart`);

  return compared.filter((change) => change.tag !== change.to.version);
}

function short(commit) {
  return commit?.slice(0, 8) ?? 'unknown';
}

function description() {
  const rows = changes.map(
    ({ app, tag, from, to }) =>
      `| \`${app}\` | \`${tag}\` (${short(from?.commit)}) | \`${to.version}\` (${short(to.commit)}) |`,
  );

  return `Pins production to what staging runs. Merging deploys it; reverting the merge rolls it back.

| App | Now | To |
| --- | --- | --- |
${rows.join('\n')}

## Changes

${developerChangelog(incoming()) || 'No commits found.'}
`;
}

// What staging's charts have that the oldest of production's does not.
// A chart built from a commit that is gone counts as built from here.
function incoming() {
  const running = changes
    .map((change) => change.from?.commit)
    .filter((commit) => commit && hasCommit(commit));

  if (running.length === 0) return [];

  const oldest = git('merge-base', '--octopus', ...running).trim();
  const staged = changes.map(({ to }) =>
    hasCommit(to.commit) ? to.commit : headCommit(),
  );

  return commitsIn(...new Set(staged), `^${oldest}`);
}

async function push() {
  const files = changes.map((change) => change.file);
  const bot = await botUser();

  gitIn(infra, 'checkout', '-B', DEPLOY_BRANCH);
  gitIn(infra, 'add', ...files);
  gitIn(infra, ...authoredBy(bot), 'commit', '-m', title);
  gitIn(
    infra,
    ...asBot,
    'push',
    '--force',
    remoteOf(INFRA_REPO),
    `HEAD:refs/heads/${DEPLOY_BRANCH}`,
  );
}
