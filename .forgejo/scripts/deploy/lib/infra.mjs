// A harbor-infra checkout, and what its environments run next to staging's
// charts.
// Env: INFRA_REPO (default harbor/harbor-infra), REGISTRY, and what
// git-tools needs.

import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { botUser } from '../../../../tools/git-tools/forgejo.js';
import {
  asBot,
  authoredBy,
  git,
  gitIn,
  remoteOf,
} from '../../../../tools/git-tools/git.js';
import { chartAt } from '../../registry-helpers.mjs';
import { pin, pinsIn } from './pins.mjs';

export const INFRA_REPO = process.env.INFRA_REPO || 'harbor/harbor-infra';
export const INFRA_BRANCH = 'master';

export const short = (commit) => commit?.slice(0, 8) ?? 'unknown';

export function cloneInfra() {
  const infra = mkdtempSync(path.join(tmpdir(), 'harbor-infra-'));
  git(
    ...asBot,
    'clone',
    '--depth=1',
    `--branch=${INFRA_BRANCH}`,
    remoteOf(INFRA_REPO),
    infra,
  );

  return infra;
}

// The pins of `environment` that are not at the newest staging chart, with
// both charts' details.
export async function behindStaging(infra, environment) {
  const pins = pinsIn(infra, environment, readdirSync('deploy/charts'));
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

// Commits `changes` as harbor-bot and pushes the commit to `branch`.
export async function pushPins(infra, changes, message, branch, ...options) {
  for (const change of changes) pin(infra, change, change.to.version);

  gitIn(infra, 'add', ...changes.map((change) => change.file));
  gitIn(infra, ...authoredBy(await botUser()), 'commit', '-m', message);
  gitIn(
    infra,
    ...asBot,
    'push',
    ...options,
    remoteOf(INFRA_REPO),
    `HEAD:refs/heads/${branch}`,
  );
}

export const table = (changes) =>
  changes
    .map(
      ({ app, tag, from, to }) =>
        `| \`${app}\` | \`${tag}\` (${short(from?.commit)}) | \`${to.version}\` (${short(to.commit)}) |`,
    )
    .join('\n');
