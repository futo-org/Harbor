// Tags the pushed commit with the version on top of RELEASE_NOTES.md, unless it
// is tagged already: the merge of the release pull request. Tagged as the
// bot, as a tag made with the job's own token starts no workflow.
//
// Env: what forgejo-helpers.mjs needs, GITHUB_REPOSITORY, GITHUB_SHA.

import { readFileSync } from 'node:fs';
import { api } from './forgejo-helpers.mjs';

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
