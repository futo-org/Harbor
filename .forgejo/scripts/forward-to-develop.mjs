// On a release branch: opens a pull request into develop for each commit
// that was made on the branch itself, so a fix that could not go through
// develop first is not lost with the branch. Commits picked from develop
// (pick-into-release.mjs) are already there, and a release's notes and
// changelog are committed to it by release-tag.mjs.
//
//   node forward-to-develop.mjs
//
// Each goes on its own `forward/<commit>` branch; one that has its branch is
// left alone. Needs the full history.
// Env: what forgejo-helpers.mjs needs, GITHUB_REPOSITORY, GITHUB_REF_NAME.

import {
  api,
  ensurePullRequest,
  git,
  gitAsBot,
  remoteOf,
} from './forgejo-helpers.mjs';

const DEVELOP = 'develop';
const RELEASE_FILES = ['RELEASE_NOTES.md', 'CHANGELOG.md'];

const changedFiles = (sha) =>
  git('.', 'show', '--name-only', '--format=', sha).split('\n').filter(Boolean);

const repo = process.env.GITHUB_REPOSITORY;
const remote = remoteOf(repo);
gitAsBot('.', 'fetch', remote, DEVELOP);
const develop = git('.', 'rev-parse', 'FETCH_HEAD').trim();
const head = git('.', 'rev-parse', 'HEAD').trim();

const FIELD = '\x1f';
const RECORD = '\x1e';
const own = git(
  '.',
  'log',
  '--reverse',
  '--no-merges',
  `--format=%H${FIELD}%s${FIELD}%b${RECORD}`,
  `${develop}..${head}`,
)
  .split(RECORD)
  .map((record) => record.trim().split(FIELD))
  .filter(
    ([sha, , body = '']) =>
      sha &&
      !body.includes('(cherry picked from commit ') &&
      changedFiles(sha).some((file) => !RELEASE_FILES.includes(file)),
  );

const bot = own.length > 0 && (await api('/user'));
let failed = false;
for (const [sha, subject] of own) {
  const branch = `forward/${sha.slice(0, 8)}`;
  if (gitAsBot('.', 'ls-remote', '--heads', remote, branch) !== '') continue;

  git('.', 'checkout', '--detach', develop);
  try {
    git(
      '.',
      '-c',
      `user.name=${bot.login}`,
      '-c',
      `user.email=${bot.email}`,
      'cherry-pick',
      '-x',
      sha,
    );
  } catch (error) {
    console.error(`${sha} does not apply to ${DEVELOP}:\n${error.stderr}`);
    git('.', 'cherry-pick', '--abort');
    failed = true;
    continue;
  }
  gitAsBot('.', 'push', remote, `HEAD:refs/heads/${branch}`);
  await ensurePullRequest({
    repo,
    base: DEVELOP,
    head: branch,
    title: subject.replace(/\s*\(#\d+\)$/, ''),
    body: `Brings ${sha} from \`${process.env.GITHUB_REF_NAME}\` to \`${DEVELOP}\`, so the next release has it too.`,
  });
}
// A fix that does not apply has to be carried over by hand.
process.exit(failed ? 1 : 0);
