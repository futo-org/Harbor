// Commits to harbor-infra the chart versions this branch built: every app of
// its channel pinned to its newest chart. harbor-infra's own CI deploys the
// commit: develop's to dev, master's to staging, and to production when it is
// promoted there.
// Needs the full history.
//
// Env: CHANNEL (dev, staging), INFRA_REPO (default harbor/harbor-infra),
// REGISTRY, and what git-tools needs.

import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  commitsIn,
  developerChangelog,
} from '../../../tools/git-tools/commit-log.js';
import { botUser } from '../../../tools/git-tools/forgejo.js';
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
import { pin, pinsIn } from './lib/pins.mjs';

const INFRA_REPO = process.env.INFRA_REPO || 'harbor/harbor-infra';
const INFRA_BRANCH = 'master';
const CHANNEL = process.env.CHANNEL;
// develop and master pin at the same time.
const ATTEMPTS = 3;

for (let attempt = 1; ; attempt++) {
  try {
    await pinCharts();
    break;
  } catch (error) {
    if (attempt === ATTEMPTS) throw error;

    console.log(`Retrying: ${error.message}`);
  }
}

async function pinCharts() {
  const infra = mkdtempSync(path.join(tmpdir(), 'harbor-infra-'));
  git(
    ...asBot,
    'clone',
    '--depth=1',
    `--branch=${INFRA_BRANCH}`,
    remoteOf(INFRA_REPO),
    infra,
  );

  const changes = await rebuilt(infra);

  if (changes.length === 0) {
    console.log(`harbor-infra pins the newest ${CHANNEL} charts`);

    return;
  }

  const message = description(changes);
  console.log(message);

  if (!process.argv.includes('--dry-run')) await push(infra, changes, message);
}

// The pins that are not at the newest chart the branch built, with both
// charts' details.
async function rebuilt(infra) {
  const pins = pinsIn(infra, CHANNEL, readdirSync('deploy/charts'));
  const compared = await Promise.all(
    pins.map(async (pinned) => ({
      ...pinned,
      from: await chartAt(pinned.chart, pinned.tag),
      to: await chartAt(pinned.chart, CHANNEL),
    })),
  );
  const unbuilt = compared.find((change) => !change.to);

  if (unbuilt) throw new Error(`${unbuilt.chart} has no ${CHANNEL} chart`);

  return compared.filter((change) => change.tag !== change.to.version);
}

function short(commit) {
  return commit?.slice(0, 8) ?? 'unknown';
}

function description(changes) {
  const rows = changes.map(
    ({ app, tag, from, to }) =>
      `| \`${app}\` | \`${tag}\` (${short(from?.commit)}) | \`${to.version}\` (${short(to.commit)}) |`,
  );

  return `Deploy harbor ${short(headCommit())} to ${CHANNEL}

| App | From | To |
| --- | --- | --- |
${rows.join('\n')}

${developerChangelog(incoming(changes))}`.trimEnd();
}

// What the new charts have that the oldest of the pinned ones does not.
// A chart built from a commit that is gone counts as built from here.
function incoming(changes) {
  const running = changes
    .map((change) => change.from?.commit)
    .filter((commit) => commit && hasCommit(commit));

  if (running.length === 0) return [];

  const oldest = git('merge-base', '--octopus', ...running).trim();
  const built = changes.map(({ to }) =>
    hasCommit(to.commit) ? to.commit : headCommit(),
  );

  return commitsIn(...new Set(built), `^${oldest}`);
}

async function push(infra, changes, message) {
  for (const change of changes) pin(infra, CHANNEL, change, change.to.version);

  gitIn(infra, 'add', ...changes.map((change) => change.file));
  gitIn(infra, ...authoredBy(await botUser()), 'commit', '-m', message);
  gitIn(
    infra,
    ...asBot,
    'push',
    remoteOf(INFRA_REPO),
    `HEAD:refs/heads/${INFRA_BRANCH}`,
  );
}
