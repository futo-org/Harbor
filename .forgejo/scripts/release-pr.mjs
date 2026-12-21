// On a `release/v<version>` branch: writes the version's section of
// RELEASE_NOTES.md (for the people using Harbor) and of CHANGELOG.md (the
// pull requests, for the people working on it), and opens the release pull
// request. Merging it tags the version (release-tag.mjs).
//
//   node release-pr.mjs [--dry-run]
//
// The release notes are release-notes.mjs's and are written once: edit them
// on the branch. The changelog follows the branch's commits. Run on a full
// checkout with the tags.
// Env: what forgejo-helpers.mjs and release-notes.mjs need, GITHUB_REPOSITORY,
// GITHUB_REF_NAME, RELEASE_BASE (default master).

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { commitsIn, developerChangelog } from './commit-log.mjs';
import {
  commitAsBot,
  ensurePullRequest,
  git,
  gitAsBot,
  remoteOf,
} from './forgejo-helpers.mjs';

const NOTES_FILE = 'RELEASE_NOTES.md';
const CHANGELOG_FILE = 'CHANGELOG.md';
const COMMIT_SUBJECT = 'Release notes for v';

const dryRun = process.argv.includes('--dry-run');
const repo = process.env.GITHUB_REPOSITORY;
const branch = process.env.GITHUB_REF_NAME;
const version = branch.match(/^release\/v(\d+\.\d+\.\d+\S*)$/)?.[1];
if (!version) throw new Error(`${branch} is not release/v<version>`);

const sectionsOf = (file) => readFileSync(file, 'utf8').split(/^(?=## )/m);
const isOf = (section) => section.startsWith(`## ${version} `);

// The file with the version's section on top, in place of the one it has.
function withSection(file, section) {
  const [header, ...sections] = sectionsOf(file);
  const others = sections.filter((s) => !isOf(s));
  return `${[header, section, ...others].map((s) => s.trimEnd()).join('\n\n')}\n`;
}

function writeNotes() {
  const file = path.join(
    mkdtempSync(path.join(tmpdir(), 'notes-')),
    'notes.md',
  );
  execFileSync('node', ['.forgejo/scripts/release-notes.mjs', file], {
    env: { ...process.env, RELEASE_VERSION: version },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  return readFileSync(file, 'utf8').trim();
}

const written = sectionsOf(NOTES_FILE).find(isOf)?.trim();
const notes = written ?? writeNotes();

// The pull requests since the last release, without this script's commits.
const tag = git(
  '.',
  'tag',
  '-l',
  'v[0-9]*',
  '--sort=-v:refname',
  '--merged',
  'HEAD',
)
  .split('\n')
  .find((t) => /^v\d+\.\d+\.\d+$/.test(t));
const commits = commitsIn(tag ? `${tag}..HEAD` : 'HEAD').filter(
  (c) => !c.subject.startsWith(COMMIT_SUBJECT),
);
// Dated like the notes, so it only changes with the commits.
const heading = notes.match(/^## .*$/m)[0];
const changes = developerChangelog(commits);
const changelog = `${heading}\n\n${changes}`;

console.log(`${notes}\n\n${changelog}`);
if (dryRun) process.exit(0);

writeFileSync(NOTES_FILE, withSection(NOTES_FILE, notes));
writeFileSync(CHANGELOG_FILE, withSection(CHANGELOG_FILE, changelog));
if (git('.', 'status', '--porcelain', NOTES_FILE, CHANGELOG_FILE) !== '') {
  await commitAsBot(
    '.',
    [NOTES_FILE, CHANGELOG_FILE],
    `${COMMIT_SUBJECT}${version}`,
  );
  gitAsBot('.', 'push', remoteOf(repo), `HEAD:refs/heads/${branch}`);
}

await ensurePullRequest({
  repo,
  base: process.env.RELEASE_BASE || 'master',
  head: branch,
  title: `Release v${version}`,
  body: `${notes}

<details>
<summary>Changelog</summary>

${changes}

</details>

---
Merging this tags \`v${version}\` at the merge commit, which submits this branch's apps to the stores and publishes the packages. To change the release notes, edit the \`${version}\` section of \`${NOTES_FILE}\` on this branch; \`${CHANGELOG_FILE}\` is rewritten from the branch's commits.
`,
});
