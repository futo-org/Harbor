// The developer changelog of a release: its commits since the release before.

import {
  commitsIn,
  developerChangelog,
} from '../../../../tools/git-tools/commit-log.js';
import { releaseBefore } from '../../../../tools/git-tools/versions.js';

// `to` is the release's tag, or the commit about to be released.
export function releaseChangelog(version, to) {
  const previous = releaseBefore(version);

  if (!previous) return developerChangelog(commitsIn(to));

  // The release before is on its own branch: skip what was picked into both.
  return developerChangelog(
    commitsIn('--cherry-pick', '--right-only', `v${previous}...${to}`),
  );
}
