// On a release/v<version> branch: commits the release's notes and changelog
// to it and opens the release pull request into develop.
// The notes are rewritten as the branch changes until someone edits them.
// Needs the full history and the tags.
//
// Env: GITHUB_REPOSITORY, GITHUB_REF_NAME, and what git-tools and
// release-notes.mjs need.

import { developerChangelog } from '../../../tools/git-tools/commit-log.js';
import {
  botUser,
  comment,
  commentsOn,
  putPullRequest,
} from '../../../tools/git-tools/forgejo.js';
import {
  asBot,
  authoredBy,
  git,
  remoteOf,
} from '../../../tools/git-tools/git.js';
import {
  CHANGELOG,
  headingOf,
  NOTES,
  putSection,
} from '../../../tools/git-tools/release-files.js';
import { isReleased, versionOf } from '../../../tools/git-tools/versions.js';
import { releaseChangelog } from './lib/changelog.mjs';
import { currentNotes } from './lib/notes.mjs';

const DEVELOP = 'develop';
const REMINDER = '<!-- changes since the notes were edited -->';

const repo = process.env.GITHUB_REPOSITORY;
const branch = process.env.GITHUB_REF_NAME;
const version = versionOf(branch);

if (!version) {
  throw new Error(`${branch} is not release/v<version>, like release/v2.30.0`);
}

if (isReleased(version)) {
  console.log(`v${version} is released`);
  process.exit(0);
}

const bot = await botUser();
const notes = currentNotes(version, bot);
const changelog = releaseChangelog(version, 'HEAD');

putSection(NOTES, version, notes.text);
putSection(CHANGELOG, version, `${headingOf(notes.text)}\n\n${changelog}`);
pushIfChanged();

const pull = await putPullRequest({
  repo,
  head: branch,
  base: DEVELOP,
  title: `Release v${version}`,
  body: description(),
});

if (notes.uncovered.length > 0) await remind();

function pushIfChanged() {
  if (git('status', '--porcelain', NOTES, CHANGELOG) === '') return;

  git('add', NOTES, CHANGELOG);
  git(...authoredBy(bot), 'commit', '-m', `Release notes of v${version}`);
  // Rejected if the branch moved on. That push runs this again.
  git(...asBot, 'push', remoteOf(repo), `HEAD:refs/heads/${branch}`);
}

function description() {
  return `${notes.text}

---
Merging this releases \`v${version}\`: it tags \`${branch}\`, which builds the production apps, submits them to the stores and publishes the packages, and brings the branch back to \`${DEVELOP}\`.

To change the notes, edit the \`${version}\` section of \`${NOTES}\` on \`${branch}\`. Once edited they are no longer rewritten.
`;
}

// Says which changes the edited notes don't cover, once for each list.
async function remind() {
  const body = `${REMINDER}
The release notes were edited by hand, so they were not rewritten. Since then the branch has gained:

${developerChangelog(notes.uncovered)}

Add what users should know of it to the \`${version}\` section of \`${NOTES}\`.`;
  const comments = await commentsOn(repo, pull.number);
  const last = comments.findLast((c) => c.body.startsWith(REMINDER));

  if (last?.body !== body) await comment(repo, pull.number, body);
}
