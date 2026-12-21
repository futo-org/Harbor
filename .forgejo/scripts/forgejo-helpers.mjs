// The Forgejo API and git as harbor-bot (BOT_TOKEN, its HARBOR_CI_TOKEN), for
// what a job's own token cannot do: another repository, and a push or tag
// that starts workflows.
// Env: GITHUB_API_URL, GITHUB_SERVER_URL, BOT_TOKEN.

import { execFileSync } from 'node:child_process';

const env = process.env;

export function git(cwd, ...args) {
  // Renovate's commit bodies are long.
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 1024 ** 3,
  });
}

// Git with the bot's credentials, the token kept out of the arguments.
export function gitAsBot(cwd, ...args) {
  const helper = '!f() { echo username=bot; echo "password=$BOT_TOKEN"; }; f';
  return git(
    cwd,
    '-c',
    'credential.helper=',
    '-c',
    `credential.helper=${helper}`,
    ...args,
  );
}

export const remoteOf = (repo) => `${env.GITHUB_SERVER_URL}/${repo}.git`;

export async function api(path, init = {}) {
  const res = await fetch(`${env.GITHUB_API_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `token ${env.BOT_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: init.body && JSON.stringify(init.body),
  });
  if (!res.ok) {
    throw new Error(
      `${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`,
    );
  }
  return res.json();
}

export async function openPullRequest(repo, base, head) {
  for (let page = 1; ; page++) {
    const pulls = await api(
      `/repos/${repo}/pulls?state=open&limit=50&page=${page}`,
    );
    const found = pulls.find((p) => p.head.ref === head && p.base.ref === base);
    if (found || pulls.length === 0) return found;
  }
}

export async function commitAsBot(cwd, files, message) {
  const bot = await api('/user');
  git(cwd, 'add', ...files);
  git(
    cwd,
    '-c',
    `user.name=${bot.login}`,
    '-c',
    `user.email=${bot.email}`,
    'commit',
    '-m',
    message,
  );
}

// Opens the pull request, or with `update` rewrites the open one's title and
// description.
export async function ensurePullRequest({
  repo,
  base,
  head,
  title,
  body,
  update,
}) {
  const open = await openPullRequest(repo, base, head);
  if (open && !update) return console.log(`Open at ${open.html_url}`);
  const pull = open
    ? await api(`/repos/${repo}/pulls/${open.number}`, {
        method: 'PATCH',
        body: { title, body },
      })
    : await api(`/repos/${repo}/pulls`, {
        method: 'POST',
        body: { base, head, title, body },
      });
  console.log(`${open ? 'Updated' : 'Opened'} ${pull.html_url}`);
}
