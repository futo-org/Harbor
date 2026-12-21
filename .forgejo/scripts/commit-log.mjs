// Commits sorted by their `Changelog:` line: the developer changelog of a
// deploy.

import { git } from './forgejo-helpers.mjs';

const RENOVATE_AUTHOR = 'harbor-bot';

// Sections in changelog order, with the `Changelog:` values of each (as
// written in the history, typos included).
const SECTIONS = [
  ['Breaking changes', ['breaking-change']],
  ['Security', ['security']],
  ['Features', ['feature', 'featured']],
  ['Improvements', ['enhancement', 'enchantment', 'enchancement']],
  ['Fixes', ['fix', 'fixed', 'bug']],
  ['Documentation', ['documentation', 'docs']],
  ['Other', []],
  ['Dependencies', []],
];

// `revisions` are git log's: a range, or commits and `^commit`s.
export function commitsIn(...revisions) {
  const FIELD = '\x1f';
  const RECORD = '\x1e';
  const log = git(
    '.',
    'log',
    '--no-merges',
    `--format=%an${FIELD}%s${FIELD}%b${RECORD}`,
    ...revisions,
  );

  const commits = [];
  for (const record of log.split(RECORD)) {
    const [author, subject, body = ''] = record.trim().split(FIELD);
    if (!subject) continue;
    const category = body.match(/^Changelog:[ \t]*(\S+)/im)?.[1]?.toLowerCase();
    let section = SECTIONS.find(([, values]) => values.includes(category))?.[0];
    if (author === RENOVATE_AUTHOR) section = 'Dependencies';
    commits.push({ subject, section: section ?? 'Other' });
  }
  return commits;
}

export function developerChangelog(commits) {
  let changelog = '';
  for (const [title] of SECTIONS) {
    const subjects = commits
      .filter((c) => c.section === title)
      .map((c) => `- ${c.subject}`);
    if (subjects.length === 0) continue;
    changelog +=
      title === 'Dependencies'
        ? `<details>\n<summary>Dependencies (${subjects.length})</summary>\n\n${subjects.join('\n')}\n\n</details>\n\n`
        : `### ${title}\n\n${subjects.join('\n')}\n\n`;
  }
  return changelog.trimEnd();
}
