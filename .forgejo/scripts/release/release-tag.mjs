// On develop, after the release pull request merged: tags the version on
// top of RELEASE_NOTES.md, which starts release.yml.
// The tag goes on the release branch's head, which is what was tested.
//
// Env: GITHUB_REPOSITORY, and what git-tools needs.

import { api } from '../../../tools/git-tools/forgejo.js';
import { asBot, git, remoteOf } from '../../../tools/git-tools/git.js';
import { NOTES, topVersion } from '../../../tools/git-tools/release-files.js';
import { branchOf, isVersion } from '../../../tools/git-tools/versions.js';

const repo = process.env.GITHUB_REPOSITORY;
const version = topVersion(NOTES);

if (!isVersion(version ?? ''))
  throw new Error(`${NOTES} has no version on top`);

if (await isTagged()) {
  console.log(`v${version} is tagged already`);
  process.exit(0);
}

const target = await releasedCommit();

await api(`/repos/${repo}/tags`, {
  method: 'POST',
  body: { tag_name: `v${version}`, target },
});
console.log(`Tagged v${version} at ${target}`);

// Asks the server: the checkout has no tags.
async function isTagged() {
  const res = await fetch(
    `${process.env.GITHUB_API_URL}/repos/${repo}/tags/v${version}`,
  );

  return res.ok;
}

// The merged pull request's head, as the branch may be gone or have moved.
async function releasedCommit() {
  const branch = branchOf(version);
  const number = git('log', '-1', '--format=%s').match(/\(#(\d+)\)\s*$/)?.[1];
  const pull =
    number && (await api(`/repos/${repo}/pulls/${number}`).catch(() => null));

  if (pull?.head.ref === branch) return pull.head.sha;

  const [sha] = git(
    ...asBot,
    'ls-remote',
    '--heads',
    remoteOf(repo),
    branch,
  ).split('\t');

  if (!sha) throw new Error(`Nothing to tag: ${branch} is gone`);

  return sha;
}
