// On a release tag: the builds its release branch recorded
// (record-release-build.mjs).
//
//   node fetch-release-build.mjs --store <android|ios>   prints the EAS build id
//   node fetch-release-build.mjs --apk                    writes
//     apps/harbor/{harbor.apk,eas-build.json}, as an APK build job leaves them
//
// Env: GITHUB_REF_NAME (v<version>), STATIC_PUBLIC_BASE_URL.

import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const [mode, platform] = process.argv.slice(2);
const tag = process.env.GITHUB_REF_NAME;
const publicBaseUrl = process.env.STATIC_PUBLIC_BASE_URL.replace(/\/$/, '');

const res = await fetch(
  `${publicBaseUrl}/apk/production/releases/${tag}.json`,
  {
    cache: 'no-store',
  },
);
if (!res.ok) {
  throw new Error(
    `No builds recorded for ${tag} (${res.status}): a release is tagged by merging its release/${tag} branch`,
  );
}
const record = await res.json();

if (mode === '--store') {
  const id = record.store[platform];
  if (!id) throw new Error(`No ${platform} build recorded for ${tag}`);
  console.log(id);
} else if (mode === '--apk') {
  const apk = Buffer.from(await (await fetch(record.apk.url)).arrayBuffer());
  if (createHash('sha256').update(apk).digest('hex') !== record.apk.sha256) {
    throw new Error(`${record.apk.url} is not the APK that was recorded`);
  }
  writeFileSync('apps/harbor/harbor.apk', apk);
  writeFileSync('apps/harbor/eas-build.json', JSON.stringify([record.apk]));
  console.error(`${record.apk.url}, built at ${record.commit}`);
} else {
  throw new Error('usage: fetch-release-build.mjs --store <platform> | --apk');
}
