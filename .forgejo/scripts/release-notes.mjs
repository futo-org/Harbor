// User-facing release notes written by Claude (via OpenRouter) from the
// commits since the previous release tag. The model is told to drop purely
// technical changes (CI, refactors, dependency bumps, tests) and describe the
// rest in plain language for app users. Needs the full history.
//
//   node release-notes.mjs [output-file]
//
// The same notes for a release tag and for the staging and production app
// builds between releases: everything since the last `v*` tag, so a build's
// notes grow through the cycle and restart at each release.
//
// A release tag with a draft release gets the draft's notes.
//
// Env: GITHUB_SHA, GITHUB_REF_NAME, for a tag's draft GITHUB_REPOSITORY and
// what git-tools' forgejo.js needs, OPEN_ROUTER_API_TOKEN (required unless the release has the notes),
// OPEN_ROUTER_MODEL (optional override). The
// version is RELEASE_VERSION, else the tag's, else from
// apps/harbor/eas-build.json when present.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { releaseOf } from '../../tools/git-tools/forgejo.js';
import { git } from '../../tools/git-tools/git.js';
import { notesOf } from './release/lib/description.mjs';

const head = process.env.GITHUB_SHA || 'HEAD';
const tag = process.env.GITHUB_REF_NAME?.match(/^v(\d.*)$/)?.[1];
const openRouterToken = process.env.OPEN_ROUTER_API_TOKEN;
const model = process.env.OPEN_ROUTER_MODEL || 'anthropic/claude-sonnet-5.5';

const written = tag && (await draftedNotes());
if (written) {
  writeFileSync(process.argv[2] ?? 'release_notes.md', `${written}\n`);
  process.stdout.write(`${written}\n`);
  process.exit(0);
}

if (!openRouterToken) {
  console.error('OPEN_ROUTER_API_TOKEN is not set; cannot write release notes');
  process.exit(1);
}

// The notes of the tag's release, under today's date. It is a draft until
// the release is out, which only the bot can read.
async function draftedNotes() {
  if (!process.env.BOT_TOKEN) return null;

  const release = await releaseOf(process.env.GITHUB_REPOSITORY, `v${tag}`);
  const notes = notesOf(release?.body ?? '');

  if (!notes) return null;

  const today = new Date().toISOString().slice(0, 10);

  return `## ${tag} (${today})\n\n${notes.replace(/^## .*\n+/, '')}`;
}

// The next version down, as a release may be tagged off develop.
const tags = git('tag', '-l', 'v[0-9]*', '--sort=-v:refname')
  .split('\n')
  .filter(Boolean);
const atHead = new Set(
  git('tag', '-l', 'v[0-9]*', '--points-at', head).split('\n').filter(Boolean),
);
const previous =
  tags
    .slice(tags.indexOf(process.env.GITHUB_REF_NAME) + 1)
    .find((t) => !atHead.has(t)) ?? '';

const FIELD = '\x1f';
const RECORD = '\x1e';
const log = git(
  'log',
  `--format=%H${FIELD}%s${FIELD}%b${RECORD}`,
  previous ? `${previous}..${head}` : head,
);

const commits = [];
for (const record of log.split(RECORD)) {
  const [sha, subject, body = ''] = record.trim().split(FIELD);
  if (!sha || !subject) continue;
  // The Changelog trailer, where present, is a hint about the author's own
  // categorisation — pass it along, but every commit goes to the model.
  const category = body.match(/^Changelog:[ \t]*(\S+)/im)?.[1]?.toLowerCase();
  commits.push(`- ${subject}${category ? ` [${category}]` : ''}`);
}

function buildVersion() {
  const file = 'apps/harbor/eas-build.json';
  if (!existsSync(file)) return null;
  const output = JSON.parse(readFileSync(file, 'utf8'));
  const build = Array.isArray(output) ? output[0] : output;
  if (!build?.appVersion) return null;
  return build.appBuildVersion
    ? `${build.appVersion} (${build.appBuildVersion})`
    : build.appVersion;
}

const version =
  process.env.RELEASE_VERSION ?? tag ?? buildVersion() ?? head.slice(0, 8);
const date = new Date().toISOString().slice(0, 10);
const header = `## ${version} (${date})\n\n`;
console.error(`notes for ${version} since ${previous || 'the first commit'}`);

async function writeNotes(body) {
  const notes = `${header}${body.trim()}\n`;
  writeFileSync(process.argv[2] ?? 'release_notes.md', notes);
  process.stdout.write(notes);
}

if (commits.length === 0) {
  await writeNotes('No changes.');
  process.exit(0);
}

const SYSTEM_PROMPT = `You write release notes for Harbor, a social app built on the Polycentric protocol. Your audience is everyday app users, not developers.

Rules:
- Plain, friendly language. No jargon, no commit hashes, no file or module names, no protocol internals.
- Leave out purely technical changes entirely: CI/build/release tooling, refactors, dependency bumps, tests, linting, internal APIs, developer documentation. Do not mention that you left them out.
- Describe what changed from the user's point of view ("You can now...", "Fixed an issue where...").
- Group bullets under at most these headings, omitting empty ones: "### ✨ New", "### ⚡ Improvements", "### 🐛 Fixes".
- Merge related commits into a single bullet. Keep each bullet to one short sentence.
- Do not name, credit or thank anyone.
- If nothing in the list is user-facing, output exactly: "This release contains behind-the-scenes improvements and maintenance."
- Output only the markdown notes. No title line, no version number, no preamble or sign-off.`;

const userPrompt = `Commits in Harbor ${version}${previous ? ` (since ${previous})` : ''}:\n\n${commits.join('\n')}`;

const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${openRouterToken}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    model,
    max_tokens: 2000,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
  }),
});

if (!res.ok) {
  console.error(`OpenRouter request failed: ${res.status} ${await res.text()}`);
  process.exit(1);
}

const completion = await res.json();
const body = completion.choices?.[0]?.message?.content;
if (!body) {
  console.error(
    `OpenRouter returned no content: ${JSON.stringify(completion).slice(0, 2000)}`,
  );
  process.exit(1);
}

await writeNotes(body);
