// On a release branch: opens the release pull request into it
// (`release-notes/v<version>`), with the version's section on top of
// RELEASE_NOTES.md (for the people using Harbor, to be edited there) and of
// CHANGELOG.md (its pull requests). Merging it tags the version
// (release-tag.mjs).
//
//   node prepare-release.mjs [--dry-run]
//
// An open pull request is left as it is: close it and delete its branch to
// have the notes written again. Run on a full checkout with the tags.
// Env: what forgejo-helpers.mjs and release-notes.mjs need, GITHUB_REPOSITORY,
// GITHUB_REF_NAME (release/v<major>.<minor>), RELEASE_VERSION.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { releaseChangelog } from './developer-changelog.mjs';
import {
  commitAsBot,
  ensurePullRequest,
  git,
  gitAsBot,
  openPullRequest,
  remoteOf,
} from './forgejo-helpers.mjs';

const NOTES_FILE = 'RELEASE_NOTES.md';
const CHANGELOG_FILE = 'CHANGELOG.md';

const dryRun = process.argv.includes('--dry-run');
const repo = process.env.GITHUB_REPOSITORY;
const base = process.env.GITHUB_REF_NAME;
const version = process.env.RELEASE_VERSION;
const line = base.match(/^release\/v(\d+\.\d+)$/)?.[1];
if (!line) throw new Error(`${base} is not release/v<major>.<minor>`);
if (!/^\d+\.\d+\.\d+$/.test(version) || !version.startsWith(`${line}.`)) {
  throw new Error(`${version} is not a ${line} version`);
}
if (git('.', 'tag', '-l', `v${version}`).trim() !== '') {
  throw new Error(`v${version} is released already`);
}

const head = `release-notes/v${version}`;
if (!dryRun && (await openPullRequest(repo, base, head))) {
  console.log(`The pull request of ${head} is open: edit the notes there`);
  process.exit(0);
}

const notesFile = path.join(
  mkdtempSync(path.join(tmpdir(), 'notes-')),
  'notes.md',
);
execFileSync('node', ['.forgejo/scripts/release-notes.mjs', notesFile], {
  env: { ...process.env, RELEASE_VERSION: version },
  stdio: ['ignore', 'ignore', 'inherit'],
});
const notes = readFileSync(notesFile, 'utf8').trim();
const changes = releaseChangelog(version, 'HEAD');
// Dated like the notes.
const changelog = `${notes.match(/^## .*$/m)[0]}\n\n${changes}`;

console.log(`${notes}\n\n${changelog}`);
if (dryRun) process.exit(0);

// The file with the version's section on top, in place of one it has.
function withSection(file, section) {
  const [header, ...sections] = readFileSync(file, 'utf8').split(/^(?=## )/m);
  const others = sections.filter((s) => !s.startsWith(`## ${version} `));
  return `${[header, section, ...others].map((s) => s.trimEnd()).join('\n\n')}\n`;
}
writeFileSync(NOTES_FILE, withSection(NOTES_FILE, notes));
writeFileSync(CHANGELOG_FILE, withSection(CHANGELOG_FILE, changelog));

const title = `Release v${version}`;
git('.', 'checkout', '-B', head);
await commitAsBot('.', [NOTES_FILE, CHANGELOG_FILE], title);
gitAsBot('.', 'push', '--force', remoteOf(repo), `HEAD:refs/heads/${head}`);
await ensurePullRequest({
  repo,
  base,
  head,
  title,
  body: `${notes}

<details>
<summary>Changelog</summary>

${changes}

</details>

---
Merging this into \`${base}\` tags \`v${version}\`, which builds the production apps, submits them to the stores and publishes the packages. Until then, edit the \`${version}\` section of \`${NOTES_FILE}\` on this branch to change the notes.
`,
});
