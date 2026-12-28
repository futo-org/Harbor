// Prints, as step outputs, the image a chart releases with: its name, and
// the newest commit at or before HEAD it was built for. Needs the history.
//
//   node released-image.mjs <chart>
//
// Env: REGISTRY.

import { git } from '../../../tools/git-tools/git.js';
import { digest, imageOf } from '../registry-helpers.mjs';

const SEARCHED = 300;

const [chart] = process.argv.slice(2);
const image = imageOf(chart);
const commit = await newestBuilt();

console.log(`image=${image}`);
console.log(`commit=${commit}`);

async function newestBuilt() {
  const commits = git('log', '--format=%H', '-n', String(SEARCHED)).split('\n');

  for (const candidate of commits.filter(Boolean)) {
    if (await digest(image, candidate)) return candidate;
  }

  throw new Error(`No ${image} image in the last ${SEARCHED} commits`);
}
