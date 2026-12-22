// On develop, when the push is the merge of a release pull request: commits
// the release's notes and changelog (from the pull request's description) on
// top of the release branch's head, tags that, which starts release.yml, and
// commits the same to develop.
// The tag is on the branch, not on develop's merge commit: it is what was
// built and tested.
//
//   node release-tag.mjs --check   prints whether the push is such a merge
//
// Env: GITHUB_REPOSITORY, GITHUB_API_URL, and what git-tools needs (not for
// --check).

import { botUser } from '../../../tools/git-tools/forgejo.js';
import {
  asBot,
  authoredBy,
  git,
  remoteOf,
} from '../../../tools/git-tools/git.js';
import {
  bodyOf,
  CHANGELOG,
  NOTES,
  putSection,
} from '../../../tools/git-tools/release-files.js';
import { versionOf } from '../../../tools/git-tools/versions.js';
import { parse } from './lib/description.mjs';

const DEVELOP = 'develop';

const env = process.env;
const repo = env.GITHUB_REPOSITORY;
const remote = remoteOf(repo);
const pull = await mergedReleasePullRequest();

if (process.argv.includes('--check')) {
  console.log(String(Boolean(pull)));
  process.exit(0);
}

if (!pull) {
  console.log('Not the merge of a release pull request');
  process.exit(0);
}

const version = versionOf(pull.head.ref);
const description = parse(pull.body);

if (!description) throw new Error(`#${pull.number} has no notes to release`);

const today = new Date().toISOString().slice(0, 10);
const heading = `## ${version} (${today})`;
const notes = `${heading}\n\n${bodyOf(description.notes)}`;
const changelog = `${heading}\n\n${description.changelog}`;
const bot = await botUser();

// The tag first: it has to hold the notes release.yml reads.
git(...asBot, 'fetch', remote, `refs/pull/${pull.number}/head`);
commitNotesOn('FETCH_HEAD');
git(...asBot, 'push', remote, `HEAD:refs/tags/v${version}`);
console.log(`Tagged v${version}`);

git(...asBot, 'fetch', remote, DEVELOP);
commitNotesOn('FETCH_HEAD');
git(...asBot, 'push', remote, `HEAD:refs/heads/${DEVELOP}`);

// The pull request of the pushed squash commit, `(#N)` in its subject, when
// it is a release branch's and its version has no tag. Read without a token,
// so --check needs no secrets.
async function mergedReleasePullRequest() {
  const number = git('log', '-1', '--format=%s').match(/\(#(\d+)\)\s*$/)?.[1];

  if (!number) return null;

  const read = async (path) => {
    const res = await fetch(`${env.GITHUB_API_URL}/repos/${repo}/${path}`);

    return res.ok ? res.json() : null;
  };
  const found = await read(`pulls/${number}`);
  const released = found?.merged && versionOf(found.head.ref);

  if (!released || (await read(`tags/v${released}`))) return null;

  return found;
}

function commitNotesOn(commit) {
  git('checkout', '--detach', commit);
  putSection(NOTES, version, notes);
  putSection(CHANGELOG, version, changelog);
  git('add', NOTES, CHANGELOG);
  git(...authoredBy(bot), 'commit', '-m', `Release notes of v${version}`);
}
