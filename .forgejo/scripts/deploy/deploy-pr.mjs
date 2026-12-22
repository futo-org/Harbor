// Opens or updates the production deploy pull request in harbor-infra
// (deploy/production): every production chart pinned to what staging runs.
// Needs the full history.
//
// Env: what lib/infra.mjs needs.

import {
  commitsIn,
  developerChangelog,
} from '../../../tools/git-tools/commit-log.js';
import { putPullRequest } from '../../../tools/git-tools/forgejo.js';
import { git, hasCommit, headCommit } from '../../../tools/git-tools/git.js';
import {
  behindStaging,
  cloneInfra,
  INFRA_BRANCH,
  INFRA_REPO,
  pushPins,
  short,
  table,
} from './lib/infra.mjs';

const DEPLOY_BRANCH = 'deploy/production';

const infra = cloneInfra();
const changes = await behindStaging(infra, 'prod');

if (changes.length === 0) {
  console.log('Production runs what staging runs');
  process.exit(0);
}

const title = `Deploy harbor ${short(headCommit())} to production`;
const body = description();
console.log(`${title}\n\n${body}`);

if (!process.argv.includes('--dry-run')) {
  await pushPins(infra, changes, title, DEPLOY_BRANCH, '--force');
  await putPullRequest({
    repo: INFRA_REPO,
    head: DEPLOY_BRANCH,
    base: INFRA_BRANCH,
    title,
    body,
  });
}

function description() {
  return `Pins production to what staging runs. Merging deploys it; reverting the merge rolls it back.

| App | Now | To |
| --- | --- | --- |
${table(changes)}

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
