---

title: Branches and Releases
sidebar_label: Branches and Releases
sidebar_position: 10
---

# Branches and Releases

How a change gets from a pull request to production. The CI itself is
described in
[`.forgejo/README.md`](https://code.futo.org/harbor/harbor/src/branch/develop/.forgejo/README.md).

Services (and web) and the apps ship differently. A service can deploy at any
time and be rolled back; an app release goes through store review and cannot
be taken back. So services deploy from a release branch whenever it changes,
and the apps are released from it only when it is tagged.

## Branches

| Branch               | What it is                      | Runs as   |
| -------------------- | ------------------------------- | --------- |
| `develop`            | Where every pull request merges | `dev`     |
| `release/v<version>` | A release, cut from `develop`   | `staging` |

The variants and where each one is installed from are in
[Apps and Variants](./apps-and-variants.md).

`develop` never waits for a release. A release is a branch cut from it and
named for its version, such as `release/v2.30.0`. It comes back to `develop`
once, when its release pull request merges.

## Pull requests

Branch from `develop` and open the pull request against it. `PR / Complete`
is the required check.

A pull request is squashed into one commit, titled with the pull request's
title and number. That title is what the deploy pull request and the release
list, so write it for someone deciding whether to deploy.

The description ends with a `Changelog:` line. It sorts the commit in those
lists and hints the release notes at what matters to users:

| `Changelog:`      | Listed under     |
| ----------------- | ---------------- |
| `breaking-change` | Breaking changes |
| `feature`         | Features         |
| `enhancement`     | Improvements     |
| `security`        | Security         |
| `fix`             | Fixes            |
| `documentation`   | Documentation    |
| anything else     | Other            |

## Fixing a release

A fix goes into `develop` first, like any other change. Put the
`pick into release` label on its pull request before merging: the bot
(`harbor-bot`, the account Renovate also runs as) cherry-picks it onto the
newest release branch and comments on the pull request with the outcome.

If the pick does not apply, or the fix cannot go through `develop` first,
open the pull request against the release branch instead. It reaches
`develop` with the release.

## Services and web

A push to a release branch, a pick included, deploys the services it touched
to staging and runs the web end-to-end suite there. No app is built.

As soon as that push has built, the bot opens the `deploy/production` pull
request in [harbor-infra](https://code.futo.org/harbor/harbor-infra), or
updates the one already open. It pins every production service and web to the
version staging runs and lists the commits that brings. It does not wait for
the end-to-end suite: check staging before merging. Merging it deploys;
reverting the merge rolls back. Nothing else changes what production runs.

## Apps and packages

A release is a branch named for its version, such as `release/v2.30.0`. To
make one, run the `Start release` workflow and choose what to raise of the
last release's version: `minor` (the default), `patch` or `major`. You can
give the exact version instead. Pushing such a branch from `develop` by hand
does the same.

The new branch deploys to staging and opens the production deploy pull
request. The bot also:

- commits the version's section to two files on the branch:
  - `RELEASE_NOTES.md`, for the people using Harbor: what is new, in plain
    language. It is what the stores, the app's update sheet and the release
    will show.
  - `CHANGELOG.md`, for the people working on Harbor: the pull requests of
    the release, grouped by their `Changelog:` line.
- opens the release pull request: the release branch into `develop`. It is
  the only pull request of the release.

Both files follow the branch. As fixes are picked into it, the bot rewrites
the changelog, and the notes too, until someone edits the notes. From your
first edit of `RELEASE_NOTES.md` on the branch the notes are yours: the bot
leaves them alone and comments on the pull request with each change that
arrives afterwards, so you can add what users should know of it.

The pull request stays open while the release is tested on staging and its
services go to production. The staging apps are built from the release
branch by running the `Deploy app` workflow on it by hand; they carry the
branch's version.

Merging the pull request is the release. The bot tags `v<version>` on the
release branch, and the tag builds the production apps and submits them to
the stores, publishes the production APK and its update manifest, the npm
packages, crates and Kotlin SDK, and makes the release with those notes. The
merge is also what brings the branch's fixes, the notes and the changelog
back to `develop`.

A patch release is a branch of its own, cut from the release it fixes: run
`Start release` with `patch`.

No version is committed anywhere else: between releases a build's version is
worked out from the last tag.
