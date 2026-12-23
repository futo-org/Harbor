// The draft release's description: the notes, to edit there, and the
// changelog. It also records which notes the bot wrote and at which commit,
// so an edit can be told from a rewrite.

import { createHash } from 'node:crypto';

const NOTES = /<!-- notes -->\n([\s\S]*?)\n<!-- \/notes -->/;
const CHANGELOG = /<!-- changelog -->\n([\s\S]*?)\n<!-- \/changelog -->/;
const WRITTEN = /<!-- written (\S+) at ([0-9a-f]+) -->/;

const hashOf = (text) =>
  createHash('sha256').update(text.trim()).digest('hex').slice(0, 12);

export const notesOf = (body) => body.match(NOTES)?.[1].trim();

// `writtenAt` is the commit the bot last wrote the notes for. `uncovered` is
// the changelog of what the branch gained since edited notes were written.
export function describe({
  version,
  branch,
  notes,
  changelog,
  writtenAt,
  edited,
  uncovered,
}) {
  // Edited notes keep a hash that isn't theirs, so they stay edited.
  const hash = edited ? 'edited' : hashOf(notes);
  const reminder = uncovered
    ? `
**Not in the notes yet.** They were edited by hand, so they were not rewritten. Since then the branch has gained:

${uncovered}
`
    : '';

  return `<!-- notes -->
${notes.trim()}
<!-- /notes -->

<details>
<summary>Changelog</summary>

<!-- changelog -->
${changelog}
<!-- /changelog -->

</details>

---
${reminder}
To release \`v${version}\`, run the \`Publish release\` workflow on \`${branch}\`: it tags the branch's head, which builds the production apps, submits them to the stores and publishes the packages. This draft is published once all of that is done.

To change the notes, edit them here, between the \`notes\` markers. Once edited they are no longer rewritten.
<!-- written ${hash} at ${writtenAt} -->
`;
}

// Null when the description is not one of ours.
export function parse(body) {
  const notes = notesOf(body);
  const [, hash, writtenAt] = body.match(WRITTEN) ?? [];

  if (!notes || !writtenAt) return null;

  return {
    notes,
    changelog: body.match(CHANGELOG)?.[1].trim() ?? '',
    writtenAt,
    edited: hash !== hashOf(notes),
  };
}
