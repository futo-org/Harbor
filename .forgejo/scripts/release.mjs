// Publishes the tag's draft release (or creates or updates its release) and
// attaches assets.
//
//   node release.mjs <notes-file> [name=path ...]
//
// Env: GITHUB_REPOSITORY, GITHUB_REF_NAME, GITHUB_SHA, and what git-tools'
// forgejo.js needs.

import { readFileSync } from 'node:fs';
import { api, releaseOf } from '../../tools/git-tools/forgejo.js';

const [notesFile, ...assets] = process.argv.slice(2);
const tag = process.env.GITHUB_REF_NAME;
const releases = `/repos/${process.env.GITHUB_REPOSITORY}/releases`;

const fields = {
  tag_name: tag,
  target_commitish: process.env.GITHUB_SHA,
  name: tag,
  body: readFileSync(notesFile, 'utf8'),
  prerelease: tag.includes('-'),
  draft: false,
};

const existing = await releaseOf(process.env.GITHUB_REPOSITORY, tag);
const { id } = existing
  ? await api(`${releases}/${existing.id}`, { method: 'PATCH', body: fields })
  : await api(releases, { method: 'POST', body: fields });
console.log(`${existing ? 'Updated' : 'Created'} release ${tag} (#${id})`);

const current = await api(`${releases}/${id}/assets`);
for (const asset of assets) {
  const eq = asset.indexOf('=');
  const name = eq > 0 ? asset.slice(0, eq) : asset.split('/').pop();
  const file = eq > 0 ? asset.slice(eq + 1) : asset;
  for (const old of current.filter((a) => a.name === name)) {
    await api(`${releases}/${id}/assets/${old.id}`, { method: 'DELETE' });
  }
  const form = new FormData();
  form.append('attachment', new Blob([readFileSync(file)]), name);
  await api(`${releases}/${id}/assets?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    body: form,
  });
  console.log(`Attached ${name}`);
}
