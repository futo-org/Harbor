// The chart versions an environment is pinned to in a harbor-infra checkout.
// An app is a Flux Kustomization that patches the chart tag of the
// OCIRepository in its base.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const APPS = 'kubernetes/apps';
const TAG = /(\n +ref:\n +tag: )(\S+)/;

// Every app of `environment` (staging, prod) that runs one of `charts`: its
// file, chart and pinned tag.
export function pinsIn(infra, environment, charts) {
  const apps = `${APPS}/${environment}`;

  return readdirSync(path.join(infra, apps))
    .map((app) => pinOf(infra, `${apps}/${app}/${app}.yaml`, app))
    .filter((pin) => pin && charts.includes(pin.chart));
}

function pinOf(infra, file, app) {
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
    - # The chart version this runs, set by harbor/harbor's deploy job.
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
