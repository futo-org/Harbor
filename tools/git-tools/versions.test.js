import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  branchOf,
  bump,
  compare,
  isPatch,
  sameMinor,
  versionOf,
} from './versions.js';

test('bump', () => {
  assert.equal(bump('2.29.3', 'patch'), '2.29.4');
  assert.equal(bump('2.29.3', 'minor'), '2.30.0');
  assert.equal(bump('2.29.3', 'major'), '3.0.0');
  assert.throws(() => bump('2.29.3', ''));
});

test('compare orders by number', () => {
  assert.ok(compare('2.9.0', '2.10.0') < 0);
  assert.equal(compare('2.30.0', '2.30.0'), 0);
});

test('release branches', () => {
  assert.equal(branchOf('2.30.0'), 'release/v2.30.0');
  assert.equal(versionOf('release/v2.30.0'), '2.30.0');
  assert.equal(versionOf('release/v2.30'), undefined);
  assert.equal(versionOf('develop'), undefined);
});

test('patches', () => {
  assert.ok(isPatch('2.30.1'));
  assert.ok(!isPatch('2.30.0'));
  assert.ok(sameMinor('2.30.1', '2.30.0'));
  assert.ok(!sameMinor('2.31.0', '2.30.0'));
});
