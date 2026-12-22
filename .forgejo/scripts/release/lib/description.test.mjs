import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describe, parse } from './description.mjs';

const written = {
  version: '2.30.0',
  branch: 'release/v2.30.0',
  notes: '## 2.30.0 (2026-12-22)\n\n- A thing.',
  changelog: '### Fixes\n\n- Fix (#1)',
  writtenAt: 'abc123',
};

test('reads back what it wrote', () => {
  const read = parse(describe(written));

  assert.equal(read.notes, written.notes);
  assert.equal(read.changelog, written.changelog);
  assert.equal(read.writtenAt, 'abc123');
  assert.equal(read.edited, false);
});

test('notices an edit, and keeps noticing it', () => {
  const edited = parse(describe(written).replace('- A thing.', '- Reworded.'));

  assert.equal(edited.notes, '## 2.30.0 (2026-12-22)\n\n- Reworded.');
  assert.equal(edited.edited, true);
  assert.equal(parse(describe({ ...written, ...edited })).edited, true);
});

test('lists what edited notes do not cover', () => {
  const body = describe({ ...written, uncovered: '- Late fix (#2)' });

  assert.match(body, /Not in the notes yet[\s\S]*- Late fix \(#2\)/);
  assert.equal(parse(body).notes, written.notes);
  assert.doesNotMatch(describe(written), /Not in the notes yet/);
});

test('ignores a description it did not write', () => {
  assert.equal(parse('Just some text.'), null);
});
