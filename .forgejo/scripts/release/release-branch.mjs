// On a release/v<version> branch: drafts the version's release and keeps its
// description up to the branch: the notes and the changelog. The release
// takes its notes from the draft and publishes it at the end (release.yml).
// It commits nothing. The notes are rewritten as the branch changes until
// someone edits them.
// Needs the full history and the tags.
//
// Env: GITHUB_REPOSITORY, GITHUB_REF_NAME, and what git-tools and
// release-notes.mjs need.

import { developerChangelog } from '../../../tools/git-tools/commit-log.js';
import {
  draftRelease,
  putDraftRelease,
} from '../../../tools/git-tools/forgejo.js';
import { isReleased, versionOf } from '../../../tools/git-tools/versions.js';
import { releaseChangelog } from './lib/changelog.mjs';
import { describe, parse } from './lib/description.mjs';
import { currentNotes } from './lib/notes.mjs';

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

const tag = `v${version}`;
const open = await draftRelease(repo, tag);
const current = currentNotes(version, open && parse(open.body));

await putDraftRelease({
  repo,
  tag,
  target: branch,
  body: describe({
    ...current,
    version,
    branch,
    changelog: releaseChangelog(version, 'HEAD'),
    uncovered:
      current.uncovered.length > 0 && developerChangelog(current.uncovered),
  }),
});
