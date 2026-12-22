import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  bodyOf,
  headingOf,
  putSection,
  sectionOf,
  topVersion,
} from './release-files.js';

const file = path.join(mkdtempSync(path.join(tmpdir(), 'notes-')), 'NOTES.md');
const OLD = '## 2.29.0 (2026-12-18)\n\n- Old.';
const NEW = '## 2.30.0 (2026-12-22)\n\n- New.';

test('puts a section on top', () => {
  writeFileSync(file, `# Notes\n\nIntro.\n\n${OLD}\n`);
  putSection(file, '2.30.0', NEW);

  assert.equal(
    readFileSync(file, 'utf8'),
    `# Notes\n\nIntro.\n\n${NEW}\n\n${OLD}\n`,
  );
  assert.equal(topVersion(file), '2.30.0');
});

test('replaces the version it already has', () => {
  putSection(file, '2.30.0', '## 2.30.0 (2026-12-23)\n\n- Newer.');

  assert.equal(sectionOf(file, '2.30.0'), '## 2.30.0 (2026-12-23)\n\n- Newer.');
  assert.equal(sectionOf(file, '2.29.0'), OLD);
  assert.equal(sectionOf(file, '2.28.0'), undefined);
});

test('heading and body', () => {
  assert.equal(headingOf(NEW), '## 2.30.0 (2026-12-22)');
  assert.equal(bodyOf(NEW), '- New.');
});
