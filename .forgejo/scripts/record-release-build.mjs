// On a release branch: uploads the production APK under its immutable name
// and records the release's builds in the static bucket, for
// fetch-release-build.mjs to find when the release merges:
//   apk/production/harbor-v<version>-<code>.apk
//   apk/production/releases/v<version>.json
// Nothing users see changes: latest.json moves at the merge.
//
//   node record-release-build.mjs <android eas-build.json> <ios eas-build.json>
//
// Reads apps/harbor/{eas-build.json,harbor.apk} (the APK build) too.
// Env: GITHUB_REF_NAME (release/v<version>), GITHUB_SHA,
// STATIC_PUBLIC_BASE_URL, and the STATIC_S3_* variables of
// tools/static-bucket.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createStaticBucket } from '../../tools/static-bucket/index.js';

const APK_FILE = 'apps/harbor/harbor.apk';

const [androidFile, iosFile] = process.argv.slice(2);
const tag = process.env.GITHUB_REF_NAME.replace(/^release\//, '');
const publicBaseUrl = process.env.STATIC_PUBLIC_BASE_URL.replace(/\/$/, '');

// `eas build --json` emits an array of builds.
const buildOf = (file) => [].concat(JSON.parse(readFileSync(file, 'utf8')))[0];
const apk = buildOf('apps/harbor/eas-build.json');
if (`v${apk.appVersion}` !== tag) {
  throw new Error(`built ${apk.appVersion} on ${process.env.GITHUB_REF_NAME}`);
}

const apkKey = `apk/production/harbor-v${apk.appVersion}-${apk.appBuildVersion}.apk`;
const record = {
  version: apk.appVersion,
  commit: process.env.GITHUB_SHA,
  apk: {
    url: `${publicBaseUrl}/${apkKey}`,
    sha256: createHash('sha256').update(readFileSync(APK_FILE)).digest('hex'),
    appVersion: apk.appVersion,
    appBuildVersion: apk.appBuildVersion,
  },
  store: {
    android: buildOf(androidFile).id,
    ios: buildOf(iosFile).id,
  },
};
writeFileSync('release-build.json', `${JSON.stringify(record, null, 2)}\n`);

const bucket = createStaticBucket();
await bucket.put(
  apkKey,
  APK_FILE,
  'application/vnd.android.package-archive',
  'public, max-age=31536000, immutable',
);
// Last, so it never names an APK that isn't there yet.
await bucket.put(
  `apk/production/releases/${tag}.json`,
  'release-build.json',
  'application/json',
  'no-cache',
);
console.log(JSON.stringify(record, null, 2));
