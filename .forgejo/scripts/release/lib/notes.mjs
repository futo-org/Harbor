// The user-facing notes of a release branch.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { commitsIn } from '../../../../tools/git-tools/commit-log.js';
import { headCommit } from '../../../../tools/git-tools/git.js';

function generated(version) {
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

function commitsSince(commit) {
  try {
    return commitsIn(`${commit}..HEAD`);
  } catch {
    // The branch was rewritten and the commit is gone.
    return null;
  }
}

// `previous` is the open pull request's parsed description, if it has one.
// Returns the notes, and the changes that edited notes don't cover yet.
export function currentNotes(version, previous) {
  const fresh = () => ({
    notes: generated(version),
    writtenAt: headCommit(),
    edited: false,
    uncovered: [],
  });

  if (!previous) return fresh();

  const since = commitsSince(previous.writtenAt);

  // Someone edited them: they are theirs now.
  if (previous.edited) return { ...previous, uncovered: since ?? [] };

  if (since?.length === 0) return { ...previous, uncovered: [] };

  return fresh();
}
