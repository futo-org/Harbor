// On a release/v<version> branch: opens the release pull request into develop
// and keeps its description up to the branch: the notes and the changelog.
// It commits nothing, so the branch's head keeps its own checks. The notes
// are rewritten as the branch changes until someone edits them.
// Needs the full history and the tags.
//
// Env: GITHUB_REPOSITORY, GITHUB_REF_NAME, and what git-tools and
// release-notes.mjs need.

import { developerChangelog } from '../../../tools/git-tools/commit-log.js';
import {
  comment,
  commentsOn,
  openPullRequest,
  putPullRequest,
} from '../../../tools/git-tools/forgejo.js';
import { isReleased, versionOf } from '../../../tools/git-tools/versions.js';
import { releaseChangelog } from './lib/changelog.mjs';
import { describe, parse } from './lib/description.mjs';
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

const open = await openPullRequest(repo, branch, DEVELOP);
const current = currentNotes(version, open && parse(open.body));
const pull = await putPullRequest({
  repo,
  head: branch,
  base: DEVELOP,
  title: `Release v${version}`,
  body: describe({
    ...current,
    version,
    branch,
    changelog: releaseChangelog(version, 'HEAD'),
  }),
});

if (current.uncovered.length > 0) await remind();

// Says which changes the edited notes don't cover, once for each list.
async function remind() {
  const body = `${REMINDER}
The release notes were edited by hand, so they were not rewritten. Since then the branch has gained:

${developerChangelog(current.uncovered)}

Add what users should know of it to the notes in the description.`;
  const comments = await commentsOn(repo, pull.number);
  const last = comments.findLast((c) => c.body.startsWith(REMINDER));

  if (last?.body !== body) await comment(repo, pull.number, body);
}
