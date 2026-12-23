// On a release/v<version> branch: tags its head v<version>, which starts
// release.yml. The version needs its draft release: that is where the
// release takes its notes from. Needs the tags.
//
// Env: GITHUB_REPOSITORY, GITHUB_REF_NAME, and git-tools'.

import { draftRelease } from '../../../tools/git-tools/forgejo.js';
import { asBot, git, remoteOf } from '../../../tools/git-tools/git.js';
import { isReleased, versionOf } from '../../../tools/git-tools/versions.js';

const repo = process.env.GITHUB_REPOSITORY;
const branch = process.env.GITHUB_REF_NAME;
const version = versionOf(branch);

if (!version) {
  throw new Error(`${branch} is not release/v<version>, like release/v2.30.0`);
}

if (isReleased(version)) throw new Error(`v${version} is released already`);

const tag = `v${version}`;

if (!(await draftRelease(repo, tag))) {
  throw new Error(`${tag} has no draft release to take its notes from`);
}

console.log(`${tag} at ${git('rev-parse', 'HEAD').trim()}`);

if (!process.argv.includes('--dry-run')) {
  git(...asBot, 'push', remoteOf(repo), `HEAD:refs/tags/${tag}`);
}
