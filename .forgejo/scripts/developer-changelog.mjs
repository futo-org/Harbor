// The developer changelog of a release: the commits since the previous one,
// grouped by their `Changelog:` line. Needs the full history and the tags.
//
//   node developer-changelog.mjs   prints it for the tag GITHUB_REF_NAME: its
//                                  section of CHANGELOG.md, when the release
//                                  pull request wrote one
//
// Env: GITHUB_REF_NAME (the v<version> tag).

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { commitsIn, developerChangelog } from './commit-log.mjs';
import { git } from './forgejo-helpers.mjs';

// `to` is the tag, or the commit about to be released as `version`.
export function releaseChangelog(version, to) {
  const number = (v) => v.slice(1).split('.').map(Number);
  const before = (a, b) =>
    number(a).reduce((order, n, i) => order || n - number(b)[i], 0) < 0;
  const previous = git('.', 'tag', '-l', 'v[0-9]*', '--sort=-v:refname')
    .split('\n')
    .filter((t) => /^v\d+\.\d+\.\d+$/.test(t))
    .find((t) => before(t, `v${version}`));

  // The previous release is on its own branch: leave out what was picked into
  // it from develop and so is in both.
  const commits = previous
    ? commitsIn('--cherry-pick', '--right-only', `${previous}...${to}`)
    : commitsIn(to);
  return developerChangelog(commits);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tag = process.env.GITHUB_REF_NAME;
  const version = tag.slice(1);
  const written =
    existsSync('CHANGELOG.md') &&
    readFileSync('CHANGELOG.md', 'utf8')
      .split(/^(?=## )/m)
      .find((section) => section.startsWith(`## ${version} `));
  console.log(
    written
      ? written.replace(/^## .*\n/, '').trim()
      : releaseChangelog(version, tag),
  );
}
