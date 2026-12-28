// Commits grouped by the `Changelog:` line of their pull request.

import { git } from './git.js';
import { CHANGELOG, NOTES } from './release-files.js';

const RENOVATE = 'harbor-bot';
const FIELD = '\x1f';
const RECORD = '\x1e';

// In changelog order, with the `Changelog:` values people have written.
const SECTIONS = {
  'Breaking changes': ['breaking-change'],
  Security: ['security'],
  Features: ['feature', 'featured'],
  Improvements: ['enhancement', 'enchantment', 'enchancement'],
  Fixes: ['fix', 'fixed', 'bug'],
  Documentation: ['documentation', 'docs'],
  Other: [],
  Dependencies: [],
};

function sectionOf(author, body) {
  if (author === RENOVATE) return 'Dependencies';

  const value = body.match(/^Changelog:[ \t]*(\S+)/im)?.[1]?.toLowerCase();
  const [section] =
    Object.entries(SECTIONS).find(([, values]) => values.includes(value)) ?? [];

  return section ?? 'Other';
}

// `revisions` are git log's. Commits of only the release files are skipped.
export function commitsIn(...revisions) {
  const log = git(
    'log',
    '--no-merges',
    `--format=%an${FIELD}%s${FIELD}%b${RECORD}`,
    ...revisions,
    '--',
    '.',
    `:!${NOTES}`,
    `:!${CHANGELOG}`,
  );

  return log
    .split(RECORD)
    .map((record) => record.trim().split(FIELD))
    .filter(([, subject]) => subject)
    .map(([author, subject, body = '']) => ({
      subject,
      section: sectionOf(author, body),
    }));
}

function listOf(title, subjects) {
  const list = subjects.map((subject) => `- ${subject}`).join('\n');

  if (title !== 'Dependencies') return `### ${title}\n\n${list}`;

  return `<details>\n<summary>Dependencies (${subjects.length})</summary>\n\n${list}\n\n</details>`;
}

export function developerChangelog(commits) {
  return Object.keys(SECTIONS)
    .map((title) => [
      title,
      commits.filter((c) => c.section === title).map((c) => c.subject),
    ])
    .filter(([, subjects]) => subjects.length > 0)
    .map(([title, subjects]) => listOf(title, subjects))
    .join('\n\n');
}
