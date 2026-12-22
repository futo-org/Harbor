// RELEASE_NOTES.md and CHANGELOG.md: a `## <version> (<date>)` section for
// each release, newest first.

import { readFileSync, writeFileSync } from 'node:fs';

export const NOTES = 'RELEASE_NOTES.md';
export const CHANGELOG = 'CHANGELOG.md';

const sectionsOf = (file) => readFileSync(file, 'utf8').split(/^(?=## )/m);

const isOf = (version) => (section) => section.startsWith(`## ${version} `);

export const sectionOf = (file, version) =>
  sectionsOf(file).find(isOf(version))?.trim();

export const topVersion = (file) =>
  sectionsOf(file)[1]?.match(/^## (\S+)/)?.[1];

export const headingOf = (section) => section.match(/^## .*$/m)[0];

export const bodyOf = (section) => section.replace(/^## .*\n/, '').trim();

// Puts the section on top, replacing the version's own if it has one.
export function putSection(file, version, section) {
  const [header, ...sections] = sectionsOf(file);
  const others = sections.filter((s) => !isOf(version)(s));
  const parts = [header, section, ...others].map((part) => part.trimEnd());

  writeFileSync(file, `${parts.join('\n\n')}\n`);
}
