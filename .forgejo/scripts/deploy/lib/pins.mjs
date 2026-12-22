// The chart versions production is pinned to in a harbor-infra checkout.
// A production app is a Flux Kustomization that patches the chart tag of the
// OCIRepository in its base.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const PROD_APPS = 'kubernetes/apps/prod';
const TAG = /(\n +ref:\n +tag: )(\S+)/;

// Every production app of one of `charts`: its file, chart and pinned tag.
export function productionPins(infra, charts) {
  return readdirSync(path.join(infra, PROD_APPS))
    .map((app) => pinOf(infra, app))
    .filter((pin) => pin && charts.includes(pin.chart));
}

function pinOf(infra, app) {
  const file = `${PROD_APPS}/${app}/${app}.yaml`;

  if (!existsSync(path.join(infra, file))) return null;

  const manifest = readFileSync(path.join(infra, file), 'utf8');
  const base = manifest.match(/^ +path: \.\/(\S+)$/m)?.[1];
  const source = base && path.join(infra, base, 'ocirepository.yaml');

  if (!source || !existsSync(source)) return null;

  const repository = readFileSync(source, 'utf8');
  const chart = repository.match(/^ +url: oci:\/\/.*\/charts\/(\S+)$/m)?.[1];
  // Without a patch the app follows its base's tag.
  const tag = (manifest.match(TAG) ?? repository.match(/^( +tag: )(\S+)$/m))[2];
  const name = repository.match(/^ {2}name: (\S+)$/m)[1];

  return { app, file, chart, tag, name };
}

export function pin(infra, { file, name }, version) {
  const target = path.join(infra, file);
  const manifest = readFileSync(target, 'utf8');
  const pinned = TAG.test(manifest)
    ? manifest.replace(TAG, `$1${version}`)
    : withPatch(file, manifest, name, version);

  writeFileSync(target, pinned);
}

function withPatch(file, manifest, name, version) {
  if (/^ {2}patches:/m.test(manifest)) {
    throw new Error(`${file} patches its base, but not the chart tag`);
  }

  return `${manifest.trimEnd()}
  patches:
    - # The chart version production runs, set by the harbor/harbor deploy
      # pull request (deploy/production).
      patch: |-
        apiVersion: source.toolkit.fluxcd.io/v1
        kind: OCIRepository
        metadata:
          name: ${name}
        spec:
          ref:
            tag: ${version}
      target:
        kind: OCIRepository
        name: ${name}
`;
}
