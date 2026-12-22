// Commits to harbor-infra the chart versions staging runs: every staging app
// pinned to the newest chart built from master. Flux rolls staging out from
// that commit.
//
// Env: what lib/infra.mjs needs.

import { headCommit } from '../../../tools/git-tools/git.js';
import {
  behindStaging,
  cloneInfra,
  INFRA_BRANCH,
  pushPins,
  short,
  table,
} from './lib/infra.mjs';

const infra = cloneInfra();
const changes = await behindStaging(infra, 'staging');

if (changes.length === 0) {
  console.log('Staging is pinned to the newest charts');
  process.exit(0);
}

const message = `Deploy harbor ${short(headCommit())} to staging

| App | Now | To |
| --- | --- | --- |
${table(changes)}`;
console.log(message);

if (!process.argv.includes('--dry-run')) {
  await pushPins(infra, changes, message, INFRA_BRANCH);
}
