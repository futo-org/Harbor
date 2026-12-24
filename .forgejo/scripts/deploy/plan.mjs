// Decides what deploy.yml builds: every service, or the ones that changed
// since the commit their chart was last built from. That is the channel's
// chart on develop and master, and the newest release candidate on a release
// branch. Needs the full history.
// After a release it also lists the charts to renumber: the ones not built
// here that are still numbered after the release before.
//
// Env: BUILD (changes, everything), CHANNEL (dev, staging), REGISTRY,
// GITHUB_REF_NAME, GITHUB_REPOSITORY, GITHUB_OUTPUT, and forgejo.js's.

import { appendFileSync } from 'node:fs';
import { api } from '../../../tools/git-tools/forgejo.js';
import { git, hasCommit } from '../../../tools/git-tools/git.js';
import {
  bump,
  compare,
  isVersion,
  versionOf,
} from '../../../tools/git-tools/versions.js';
import { chartAt, digest } from '../registry-helpers.mjs';
import { SERVICES, touches } from './lib/services.mjs';

const env = process.env;
// A release branch rarely gets more commits than this.
const CANDIDATES = 100;

const planned = [];

for (const service of SERVICES) {
  if (await changed(service)) planned.push(service);
}

const of = (kind) => planned.filter((it) => it.kind === kind);
const has = (name) => planned.some((it) => it.service === name);
const rust = of('rust');

output('rust', rust.length > 0);
output('rust_packages', rust.flatMap((it) => it.packages).join(' '));
// A matrix needs a row even when its job is skipped.
output('rust_matrix', {
  include: (rust.length > 0 ? rust : [{ service: 'none' }]).map(
    ({ service, image, dockerfile, chart }) => ({
      service,
      image,
      dockerfile,
      chart,
    }),
  ),
});
output('scraper', has('scraper'));
output('verifier_bot', has('verifier-bot'));
output('web', has('web'));

const renumbered = await stale(SERVICES.filter((it) => !planned.includes(it)));

output('renumber', renumbered.length > 0);
output('renumber_matrix', {
  include: renumbered.length > 0 ? renumbered : [{ chart: 'none' }],
});

// The charts numbered after an older release, with the number to take: the
// same build under the patch after the newest release. A release branch
// numbers its own.
async function stale(services) {
  const base = versionOf(env.GITHUB_REF_NAME) ? null : await chartBase();
  const charts = [];

  for (const { service, image = service, chart } of base ? services : []) {
    const built = await chartAt(chart, env.CHANNEL);

    if (!built || built.version.startsWith(`${base}-`)) continue;

    charts.push({
      chart,
      image,
      commit: built.commit,
      version: built.version.replace(/^[^-]*/, base),
    });
  }

  return charts;
}

// The patch after the highest release, as chart-publish numbers a chart.
// Null when the releases can't be read: nothing is renumbered then.
async function chartBase() {
  const releases = await api(
    `/repos/${env.GITHUB_REPOSITORY}/releases?limit=50`,
  ).catch(() => null);

  if (!releases) return null;

  const versions = releases
    .map((release) => release.tag_name.replace(/^v/, ''))
    .filter(isVersion)
    .sort(compare);

  return bump(versions.at(-1) ?? '0.0.0', 'patch');
}

async function changed(service) {
  if (env.BUILD === 'everything') return true;

  const built = await lastBuilt(service);

  if (!built || !hasCommit(built)) return true;

  const files = git('diff', '--name-only', built, 'HEAD').split('\n');

  return touches(files, service.paths);
}

// The commit the service's chart was last built from here, if any.
async function lastBuilt({ chart }) {
  const version = versionOf(env.GITHUB_REF_NAME);

  if (!version) return (await chartAt(chart, env.CHANNEL))?.commit;

  const since = git('merge-base', 'origin/master', 'HEAD').trim();
  const commits = git('rev-list', `--max-count=${CANDIDATES}`, `${since}..HEAD`)
    .split('\n')
    .filter(Boolean);

  for (const commit of commits) {
    const candidate = `${version}-rc.g${commit.slice(0, 8)}`;

    if (await digest(`charts/${chart}`, candidate)) return commit;
  }

  return null;
}

function output(name, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);

  console.log(`${name}=${text}`);

  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${name}=${text}\n`);
}
