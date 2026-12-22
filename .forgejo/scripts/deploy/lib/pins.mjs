// The chart versions harbor-infra pins. Staging and production run the tag of
// each app's OCIRepository in kubernetes/apps/base; a dev app patches that
// tag in kubernetes/apps/dev.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const APPS = 'kubernetes/apps';
const CHART = /^ +url: oci:\/\/.*\/charts\/(\S+)$/m;
const TAGS = {
  dev: /(\n +ref:\n +tag: )(\S+)/,
  staging: /(\n +tag: )(\S+)/,
};

// Every app of `channel` (dev, staging) that runs one of `charts`: the file
// that pins it, its chart and the pinned tag.
export function pinsIn(infra, channel, charts) {
  return readdirSync(path.join(infra, APPS, 'base'))
    .map((app) => pinOf(infra, channel, app))
    .filter((pin) => pin && charts.includes(pin.chart));
}

function pinOf(infra, channel, app) {
  const repository = `${APPS}/base/${app}/ocirepository.yaml`;
  const file =
    channel === 'dev' ? `${APPS}/dev/${app}/${app}.yaml` : repository;

  if (![repository, file].every((it) => existsSync(path.join(infra, it)))) {
    return null;
  }

  const read = (it) => readFileSync(path.join(infra, it), 'utf8');
  const tag = read(file).match(TAGS[channel])?.[2];

  return tag && { app, file, chart: read(repository).match(CHART)?.[1], tag };
}

export function pin(infra, channel, { file }, version) {
  const target = path.join(infra, file);

  writeFileSync(
    target,
    readFileSync(target, 'utf8').replace(TAGS[channel], `$1${version}`),
  );
}
