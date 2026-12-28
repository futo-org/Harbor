// Merges master back into develop when master has commits develop lacks: the
// squash of a develop into master pull request, or a fix made on master.
// Without it the two branches have no shared history, and the next develop
// into master pull request lists everything again and conflicts.
// Needs the full history.
//
// Env: GITHUB_REPOSITORY, and what git.js and forgejo.js need.

import { botUser } from '../forgejo.js';
import { asBot, authoredBy, git, remoteOf } from '../git.js';

const FROM = 'master';
const TO = 'develop';

const remote = remoteOf(process.env.GITHUB_REPOSITORY);
git(
  ...asBot,
  'fetch',
  remote,
  ...[FROM, TO].map((it) => `+refs/heads/${it}:refs/remotes/origin/${it}`),
);

const [from, to] = [FROM, TO].map((branch) =>
  git('rev-parse', `refs/remotes/origin/${branch}`).trim(),
);
const ahead = git('log', '--format=- %s', `${to}..${from}`);

if (!ahead) {
  console.log(`${TO} has everything on ${FROM}`);
  process.exit(0);
}

console.log(`Merging into ${TO}:\n${ahead}`);
git('checkout', '--detach', to);

try {
  git(
    ...authoredBy(await botUser()),
    'merge',
    '--no-ff',
    '-m',
    `Merge ${FROM} back into ${TO}`,
    from,
  );
} catch {
  throw new Error(
    `${FROM} does not merge into ${TO} cleanly: merge it by hand and push ${TO}`,
  );
}

if (!process.argv.includes('--dry-run')) {
  git(...asBot, 'push', remote, `HEAD:refs/heads/${TO}`);
}
