// Pushes the release/v<version> branch, which starts the release.
// The version is RELEASE_VERSION, else the last release's with RELEASE_BUMP
// (major, minor or patch) applied. Needs the tags.
//
// Env: GITHUB_REPOSITORY, RELEASE_VERSION, RELEASE_BUMP, and git-tools'.

import {
  asBot,
  git,
  hasBranch,
  remoteOf,
} from '../../../tools/git-tools/git.js';
import {
  branchOf,
  bump,
  isPatch,
  isReleased,
  isVersion,
  releases,
  sameMinor,
} from '../../../tools/git-tools/versions.js';

const MASTER = 'master';

const env = process.env;
const remote = remoteOf(env.GITHUB_REPOSITORY);
const version = env.RELEASE_VERSION || bump(releases()[0], env.RELEASE_BUMP);

if (!isVersion(version)) {
  throw new Error(`"${version}" is not a version such as 2.30.0`);
}

if (isReleased(version)) throw new Error(`v${version} is released already`);

const branch = branchOf(version);

if (hasBranch(remote, branch)) throw new Error(`${branch} exists already`);

const from = startingPoint();
console.log(`${branch} from ${from}`);

if (!process.argv.includes('--dry-run')) {
  git(...asBot, 'fetch', remote, from);
  git(...asBot, 'push', remote, `FETCH_HEAD:refs/heads/${branch}`);
}

// A patch starts from the release it fixes, anything else from master, so
// the apps never get ahead of the services.
function startingPoint() {
  if (!isPatch(version)) return MASTER;

  const fixed = releases().find((release) => sameMinor(release, version));

  if (!fixed) throw new Error(`There is no release for ${version} to fix`);

  return `v${fixed}`;
}
