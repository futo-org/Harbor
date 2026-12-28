#!/usr/bin/env node
// What dev and staging run: the commit each chart's environment tag pins (its
// appVersion) and whether the image tag agrees. Production's versions are
// pinned in harbor-infra (kubernetes/apps/prod). Reads the registry
// anonymously, so it works locally: node .forgejo/scripts/deployed.mjs
//
// Built is when the chart was packaged, not when the tag moved.
// Env: REGISTRY (default oci.futo.org/harbor).

import { readdirSync } from 'node:fs';
import { chartAt, digest, imageOf } from './registry-helpers.mjs';

const environments = ['dev', 'staging'];

const charts = readdirSync('deploy/charts')
  .sort()
  .map((name) => ({ name, image: imageOf(name) }));

const row = async ({ name, image }, environment) => {
  const chart = await chartAt(name, environment);
  if (!chart) return [name, '-', '-', '-', 'not deployed'];
  let state = 'ok';
  if (image) {
    const [live, pinned] = await Promise.all([
      digest(image, environment),
      digest(image, chart.commit),
    ]);
    if (!pinned) state = 'image missing';
    else if (live !== pinned) state = 'image tag differs';
  }
  return [
    name,
    chart.version,
    chart.commit.slice(0, 8),
    chart.built.replace('T', ' ').slice(0, 16),
    state,
  ];
};

const widths = [26, 30, 10, 18];
const print = (cells) =>
  console.log(
    `  ${cells.map((c, i) => (i < widths.length ? c.padEnd(widths[i]) : c)).join('')}`,
  );

for (const environment of environments) {
  const rows = await Promise.all(charts.map((c) => row(c, environment)));
  console.log(environment);
  print(['chart', 'version', 'commit', 'built', 'state']);
  for (const cells of rows) print(cells);
  console.log();
}
