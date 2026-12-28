// Release versions: the v<version> tags and the release/v<version> branches.

import { git } from './git.js';

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

export const isVersion = (text) => VERSION.test(text);

const numbers = (version) => version.match(VERSION).slice(1).map(Number);

// Negative when `a` is the older.
export function compare(a, b) {
  const [x, y] = [numbers(a), numbers(b)];

  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

export function bump(version, part) {
  const [major, minor, patch] = numbers(version);

  if (part === 'major') return `${major + 1}.0.0`;
  if (part === 'minor') return `${major}.${minor + 1}.0`;
  if (part === 'patch') return `${major}.${minor}.${patch + 1}`;

  throw new Error(`"${part}" is not major, minor or patch`);
}

export const isPatch = (version) => numbers(version)[2] > 0;

export const sameMinor = (a, b) =>
  numbers(a)[0] === numbers(b)[0] && numbers(a)[1] === numbers(b)[1];

// Released versions, newest first. Needs the tags.
export function releases() {
  return git('tag', '-l', 'v[0-9]*', '--sort=-v:refname')
    .split('\n')
    .map((tag) => tag.slice(1))
    .filter(isVersion);
}

export const isReleased = (version) => releases().includes(version);

export const releaseBefore = (version) =>
  releases().find((release) => compare(release, version) < 0);

export const branchOf = (version) => `release/v${version}`;

export const versionOf = (branch) =>
  branch.match(/^release\/v(\d+\.\d+\.\d+)$/)?.[1];
