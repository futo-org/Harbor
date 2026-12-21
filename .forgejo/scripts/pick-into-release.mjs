// Cherry-picks a pull request merged into develop onto the newest
// `release/v*` branch when it carries the `pick into release` label, and
// comments the outcome on it. The push deploys what it touched to staging.
//
//   node pick-into-release.mjs --check   prints true when HEAD's pull request
//                                        is to be picked (no token needed)
//   node pick-into-release.mjs           picks it
//
// The pull request is PULL_REQUEST, else the `(#N)` of HEAD's subject.
// Env: what forgejo-helpers.mjs needs, GITHUB_REPOSITORY, PULL_REQUEST.

import { api, git, gitAsBot, remoteOf } from './forgejo-helpers.mjs';

const LABEL = 'pick into release';

const env = process.env;
const repo = env.GITHUB_REPOSITORY;
const number =
  env.PULL_REQUEST ||
  git('.', 'log', '-1', '--format=%s').match(/\(#(\d+)\)\s*$/)?.[1];

async function pullRequest() {
  if (!number) return null;
  // Unauthenticated: the check runs before the job has a token.
  const res = await fetch(
    `${env.GITHUB_API_URL}/repos/${repo}/pulls/${number}`,
  );
  return res.ok ? res.json() : null;
}

const pull = await pullRequest();
const wanted =
  pull?.merged === true && pull.labels.some((label) => label.name === LABEL);
if (process.argv.includes('--check')) {
  console.log(String(wanted));
  process.exit(0);
}
if (!wanted) {
  console.log(`#${number} is not a merged pull request labelled "${LABEL}"`);
  process.exit(0);
}

const comment = (body) =>
  api(`/repos/${repo}/issues/${number}/comments`, {
    method: 'POST',
    body: { body },
  });

const remote = remoteOf(repo);
const versionOf = (ref) =>
  ref
    .match(/v(\d+)\.(\d+)/)
    .slice(1)
    .map(Number);
const branch = gitAsBot('.', 'ls-remote', '--heads', remote, 'release/v*')
  .split('\n')
  .filter(Boolean)
  .map((line) => line.split('\t')[1].replace('refs/heads/', ''))
  .sort((a, b) => {
    const [x, y] = [versionOf(a), versionOf(b)];
    return x[0] - y[0] || x[1] - y[1];
  })
  .at(-1);
if (!branch) {
  await comment('There is no release branch to pick this into.');
  process.exit(1);
}

const bot = await api('/user');
const identity = [
  '-c',
  `user.name=${bot.login}`,
  '-c',
  `user.email=${bot.email}`,
];
gitAsBot('.', 'fetch', remote, branch);
git('.', 'checkout', '--detach', 'FETCH_HEAD');
try {
  git('.', ...identity, 'cherry-pick', '-x', pull.merge_commit_sha);
} catch (error) {
  console.error(error.stderr);
  await comment(
    `Could not be picked into \`${branch}\`: the cherry-pick does not apply. Open a pull request against \`${branch}\` with the fix instead.`,
  );
  process.exit(1);
}
gitAsBot('.', 'push', remote, `HEAD:refs/heads/${branch}`);
await comment(
  `Picked into \`${branch}\` as ${git('.', 'rev-parse', 'HEAD').trim()}.`,
);
console.log(`Picked #${number} into ${branch}`);
