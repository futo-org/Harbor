// The Forgejo API as harbor-bot. The job's own token can't reach other
// repositories, and what it pushes or tags starts no workflow.
// Env: GITHUB_API_URL, BOT_TOKEN (not to read what is public).

const env = process.env;

// Without BOT_TOKEN it reads what anyone can. `body` is JSON, or a form to
// upload.
export async function api(path, { method = 'GET', body } = {}) {
  const form = body instanceof FormData;
  const res = await fetch(`${env.GITHUB_API_URL}${path}`, {
    method,
    headers: {
      ...(env.BOT_TOKEN && { Authorization: `token ${env.BOT_TOKEN}` }),
      ...(!form && { 'Content-Type': 'application/json' }),
    },
    body: form ? body : body && JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  }

  return res.status === 204 ? null : res.json();
}

export const botUser = () => api('/user');

// The tag's draft release, which only the list has. A draft has no tag yet.
export async function draftRelease(repo, tag) {
  const drafts = await api(`/repos/${repo}/releases?draft=true&limit=50`);

  return drafts.find((release) => release.draft && release.tag_name === tag);
}

// The tag's release, still a draft or published. Null when it has none.
export async function releaseOf(repo, tag) {
  const draft = await draftRelease(repo, tag);

  return (
    draft ??
    (await api(`/repos/${repo}/releases/tags/${tag}`).catch(() => null))
  );
}

// Creates the draft, or sets the open one's description. Publishing it tags
// `target`.
export async function putDraftRelease({ repo, tag, target, body }) {
  const open = await draftRelease(repo, tag);
  const fields = { tag_name: tag, target_commitish: target, name: tag, body };
  const release = open
    ? await api(`/repos/${repo}/releases/${open.id}`, {
        method: 'PATCH',
        body: fields,
      })
    : await api(`/repos/${repo}/releases`, {
        method: 'POST',
        body: { ...fields, draft: true },
      });

  console.log(`${open ? 'Updated' : 'Drafted'} ${release.html_url}`);

  return release;
}

export const comment = (repo, number, body) =>
  api(`/repos/${repo}/issues/${number}/comments`, {
    method: 'POST',
    body: { body },
  });
