// Cherry-picks a merged pull request labelled `pick into release` onto the
// newest release branch and comments the outcome on it.
// The pull request is PULL_REQUEST, else the `(#N)` of HEAD's subject.
//
//   node pick-into-release.mjs --check   prints whether there is one to pick
//
// Env: GITHUB_REPOSITORY, GITHUB_API_URL, PULL_REQUEST, and what git-tools
// needs (not for --check).

import { botUser, comment } from '../../../tools/git-tools/forgejo.js';
import {
  asBot,
  authoredBy,
  git,
  headCommit,
  remoteOf,
} from '../../../tools/git-tools/git.js';
import { compare, versionOf } from '../../../tools/git-tools/versions.js';

const LABEL = 'pick into release';

const env = process.env;
const repo = env.GITHUB_REPOSITORY;
const remote = remoteOf(repo);
const number =
  env.PULL_REQUEST ||
  git('log', '-1', '--format=%s').match(/\(#(\d+)\)\s*$/)?.[1];
const pull = await labelledPullRequest();

if (process.argv.includes('--check')) {
  console.log(String(Boolean(pull)));
  process.exit(0);
}

if (!pull) {
  console.log(`#${number} is not a merged pull request labelled "${LABEL}"`);
  process.exit(0);
}

const branch = newestReleaseBranch();

if (!branch) await fail('There is no release branch to pick this into.');

git(...asBot, 'fetch', remote, branch);
git('checkout', '--detach', 'FETCH_HEAD');

try {
  git(
    ...authoredBy(await botUser()),
    'cherry-pick',
    '-x',
    pull.merge_commit_sha,
  );
} catch (error) {
  console.error(error.stderr);
  await fail(
    `Could not be picked into \`${branch}\`: it does not apply. Open a pull request against \`${branch}\` with the fix instead.`,
  );
}

git(...asBot, 'push', remote, `HEAD:refs/heads/${branch}`);
await comment(repo, number, `Picked into \`${branch}\` as ${headCommit()}.`);

// Read without a token, so --check needs no secrets.
async function labelledPullRequest() {
  if (!number) return null;

  const res = await fetch(
    `${env.GITHUB_API_URL}/repos/${repo}/pulls/${number}`,
  );
  const found = res.ok && (await res.json());
  const wanted =
    found?.merged && found.labels.some((label) => label.name === LABEL);

  return wanted ? found : null;
}

function newestReleaseBranch() {
  return git(...asBot, 'ls-remote', '--heads', remote, 'release/v*')
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('\t')[1].replace('refs/heads/', ''))
    .filter(versionOf)
    .sort((a, b) => compare(versionOf(a), versionOf(b)))
    .at(-1);
}

async function fail(reason) {
  await comment(repo, number, reason);
  process.exit(1);
}
