// The Forgejo API as harbor-bot. The job's own token can't reach other
// repositories, and what it pushes or tags starts no workflow.
// Env: GITHUB_API_URL, BOT_TOKEN.

const env = process.env;

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${env.GITHUB_API_URL}${path}`, {
    method,
    headers: {
      Authorization: `token ${env.BOT_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: body && JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  }

  return res.json();
}

export const botUser = () => api('/user');

export async function openPullRequest(repo, head, base) {
  for (let page = 1; ; page++) {
    const pulls = await api(
      `/repos/${repo}/pulls?state=open&limit=50&page=${page}`,
    );
    const found = pulls.find(
      (pull) => pull.head.ref === head && pull.base.ref === base,
    );

    if (found || pulls.length === 0) return found;
  }
}

// Opens the pull request, or sets the open one's title and description.
export async function putPullRequest({ repo, head, base, title, body }) {
  const open = await openPullRequest(repo, head, base);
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

  return pull;
}

export const commentsOn = (repo, number) =>
  api(`/repos/${repo}/issues/${number}/comments`);

export const comment = (repo, number, body) =>
  api(`/repos/${repo}/issues/${number}/comments`, {
    method: 'POST',
    body: { body },
  });
