// Prints the developer changelog of the release tag GITHUB_REF_NAME: the
// commits since the release before. Needs the full history and the tags.

import { releaseChangelog } from './lib/changelog.mjs';

const tag = process.env.GITHUB_REF_NAME;

console.log(releaseChangelog(tag.slice(1), tag));
