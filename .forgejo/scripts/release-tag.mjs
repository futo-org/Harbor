// Tags the pushed commit with the version on top of RELEASE_NOTES.md, unless it
// is tagged already: the merge of the release pull request. Tagged as the
// bot, as a tag made with the job's own token starts no workflow. Then
// commits the version's sections of RELEASE_NOTES.md and CHANGELOG.md to
// develop, which the release branch never merges into.
//
// Env: what forgejo-helpers.mjs needs, GITHUB_REPOSITORY, GITHUB_SHA.

import { readFileSync, writeFileSync } from 'node:fs';
import {
  api,
  commitAsBot,
  git,
  gitAsBot,
  remoteOf,
} from './forgejo-helpers.mjs';

const DEVELOP = 'develop';
const FILES = ['RELEASE_NOTES.md', 'CHANGELOG.md'];

const repo = process.env.GITHUB_REPOSITORY;
const version = readFileSync('RELEASE_NOTES.md', 'utf8').match(
  /^## (\d+\.\d+\.\d+\S*)/m,
)?.[1];
if (!version) throw new Error('RELEASE_NOTES.md has no version');

const tagged = await fetch(
  `${process.env.GITHUB_API_URL}/repos/${repo}/tags/v${version}`,
);
if (tagged.ok) {
  console.log(`v${version} is tagged already`);
  process.exit(0);
}

await api(`/repos/${repo}/tags`, {
  method: 'POST',
  body: { tag_name: `v${version}`, target: process.env.GITHUB_SHA },
});
console.log(`Tagged v${version}`);

// Its sections go on top of develop's files, whatever else those have gained.
const sectionsOf = (text) => text.split(/^(?=## )/m);
const isOf = (section) => section.startsWith(`## ${version} `);
const released = FILES.map((file) =>
  sectionsOf(readFileSync(file, 'utf8')).find(isOf),
);

const remote = remoteOf(repo);
// Again when develop moved between the fetch and the push.
for (let attempt = 1; ; attempt++) {
  gitAsBot('.', 'fetch', remote, DEVELOP);
  git('.', 'checkout', '--detach', 'FETCH_HEAD');
  FILES.forEach((file, i) => {
    const [header, ...sections] = sectionsOf(readFileSync(file, 'utf8'));
    const others = sections.filter((section) => !isOf(section));
    writeFileSync(
      file,
      `${[header, released[i], ...others].map((s) => s.trimEnd()).join('\n\n')}\n`,
    );
  });
  if (git('.', 'status', '--porcelain', ...FILES) === '') break;
  await commitAsBot('.', FILES, `Release notes and changelog of v${version}`);
  try {
    gitAsBot('.', 'push', remote, `HEAD:refs/heads/${DEVELOP}`);
    break;
  } catch (error) {
    if (attempt === 3) throw error;
  }
}
console.log(`Recorded v${version} in ${DEVELOP}`);
