// Cherry-picks a merged pull request onto the branches its labels name, and
// comments the outcome on it: `pick into master` (what staging runs) and
// `pick into release` (the newest release branch).
// The pull request is PULL_REQUEST, else the `(#N)` of HEAD's subject.
//
//   node pick.mjs --check   prints whether there is one to pick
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

const TARGETS = {
  'pick into master': () => 'master',
  'pick into release': newestReleaseBranch,
};

const env = process.env;
const repo = env.GITHUB_REPOSITORY;
const remote = remoteOf(repo);
const number =
  env.PULL_REQUEST ||
  git('log', '-1', '--format=%s').match(/\(#(\d+)\)\s*$/)?.[1];
const pull = await mergedPullRequest();
const labels = (pull?.labels ?? [])
  .map((label) => label.name)
  .filter((name) => name in TARGETS);

if (process.argv.includes('--check')) {
  console.log(String(labels.length > 0));
  process.exit(0);
}

if (labels.length === 0) {
  console.log(`#${number} is not a merged pull request with a pick label`);
  process.exit(0);
}

const bot = await botUser();
const outcomes = labels.map((label) => pickInto(TARGETS[label](), label));

await comment(repo, number, outcomes.map(({ text }) => text).join('\n\n'));

if (outcomes.some(({ picked }) => !picked)) process.exit(1);

// Read without a token, so --check needs no secrets.
async function mergedPullRequest() {
  if (!number) return null;

  const res = await fetch(
    `${env.GITHUB_API_URL}/repos/${repo}/pulls/${number}`,
  );
  const found = res.ok && (await res.json());

  return found?.merged ? found : null;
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

function pickInto(branch, label) {
  if (!branch) {
    return { picked: false, text: `There is no branch for \`${label}\`.` };
  }

  git(...asBot, 'fetch', remote, branch);
  git('checkout', '--detach', 'FETCH_HEAD');

  try {
    git(...authoredBy(bot), 'cherry-pick', '-x', pull.merge_commit_sha);
  } catch (error) {
    console.error(error.stderr);
    git('cherry-pick', '--abort');

    return {
      picked: false,
      text: `Could not be picked into \`${branch}\`: it does not apply. Open a pull request against \`${branch}\` with the fix instead.`,
    };
  }

  git(...asBot, 'push', remote, `HEAD:refs/heads/${branch}`);

  return {
    picked: true,
    text: `Picked into \`${branch}\` as ${headCommit()}.`,
  };
}
