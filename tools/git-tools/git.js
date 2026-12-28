// Git, as the job or as harbor-bot.
// Env: GITHUB_SERVER_URL, BOT_TOKEN (for asBot).

import { execFileSync } from 'node:child_process';

export const remoteOf = (repo) =>
  `${process.env.GITHUB_SERVER_URL}/${repo}.git`;

export function gitIn(cwd, ...args) {
  // Renovate's commit bodies are long.
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 1024 ** 3,
  });
}

export const git = (...args) => gitIn('.', ...args);

// Put first to reach a remote as harbor-bot. Keeps the token out of argv.
export const asBot = [
  '-c',
  'credential.helper=',
  '-c',
  'credential.helper=!f() { echo username=bot; echo "password=$BOT_TOKEN"; }; f',
];

// Put first to commit or cherry-pick as a Forgejo user.
export const authoredBy = (user) => [
  '-c',
  `user.name=${user.login}`,
  '-c',
  `user.email=${user.email}`,
];

export const headCommit = (cwd = '.') => gitIn(cwd, 'rev-parse', 'HEAD').trim();

// False for a commit a rewritten branch left behind.
export function hasCommit(commit, cwd = '.') {
  try {
    execFileSync('git', ['cat-file', '-e', `${commit}^{commit}`], {
      cwd,
      stdio: 'ignore',
    });

    return true;
  } catch {
    return false;
  }
}

export const hasBranch = (remote, branch) =>
  git(...asBot, 'ls-remote', '--heads', remote, branch) !== '';
