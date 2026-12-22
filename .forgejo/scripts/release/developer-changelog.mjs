// Prints the developer changelog of the release tag GITHUB_REF_NAME: its
// section of CHANGELOG.md, else the commits since the release before.
// Needs the full history and the tags.

import { existsSync } from 'node:fs';
import {
  bodyOf,
  CHANGELOG,
  sectionOf,
} from '../../../tools/git-tools/release-files.js';
import { releaseChangelog } from './lib/changelog.mjs';

const tag = process.env.GITHUB_REF_NAME;
const version = tag.slice(1);
const written = existsSync(CHANGELOG) && sectionOf(CHANGELOG, version);

console.log(written ? bodyOf(written) : releaseChangelog(version, tag));
