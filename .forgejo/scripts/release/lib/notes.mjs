// The user-facing notes of a release branch.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { commitsIn } from '../../../../tools/git-tools/commit-log.js';
import { git } from '../../../../tools/git-tools/git.js';
import { NOTES, sectionOf } from '../../../../tools/git-tools/release-files.js';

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

// The notes to commit, and the changes hand-edited notes don't cover yet.
export function currentNotes(version, bot) {
  const written = sectionOf(NOTES, version);

  if (!written) return { text: generated(version), uncovered: [] };

  const [commit, author] = git('log', '-1', '--format=%H %ae', '--', NOTES)
    .trim()
    .split(' ');
  const since = commitsIn(`${commit}..HEAD`);

  // Someone edited them: they are theirs now.
  if (author !== bot.email) return { text: written, uncovered: since };

  if (since.length === 0) return { text: written, uncovered: [] };

  return { text: generated(version), uncovered: [] };
}
