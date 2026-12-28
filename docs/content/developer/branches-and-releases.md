---

title: Branches and Releases
sidebar_label: Branches and Releases
sidebar_position: 10
---

# Branches and Releases

How a change gets from a pull request to production. The CI itself is
described in
[`.forgejo/README.md`](https://code.futo.org/harbor/harbor/src/branch/develop/.forgejo/README.md).

Services (and web) and the apps ship separately. A service can deploy at any
time and be rolled back; an app release goes through store review and cannot
be taken back. So services deploy from `master` whenever it changes, and the
apps are released from a release branch of their own.

## Branches

| Branch               | What it is                                    | Runs as          |
| -------------------- | --------------------------------------------- | ---------------- |
| `develop`            | Where every pull request merges               | `dev`            |
| `master`             | What staging's services and web run           | `staging`        |
| `release/v<version>` | An app release in progress, cut from `master` | The staging apps |

The variants and where each one is installed from are in
[Apps and Variants](./apps-and-variants.md).

`develop` never waits for a deploy or a release. To send what it has to
staging, open a pull request from `develop` into `master` and merge it. That
pull request runs no checks: everything on it was checked on its way into
`develop`. It is squashed like any other, so the bot then merges `master`
back into `develop`, which keeps the next one down to what is new.

## Pull requests

Branch from `develop` and open the pull request against it. `PR / Complete`
is the required check.

A pull request is squashed into one commit, titled with the pull request's
title and number. That title is what the deploy commit and the release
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

## Fixes

A fix goes into `develop` first, like any other change, and does not have to
wait for the rest of `develop` to ship. Label its pull request before
merging, and the bot (`harbor-bot`, the account Renovate also runs as)
cherry-picks it and comments on the pull request with the outcome:

- `pick into master`, for a service or web fix: it goes to staging, and from
  there to production, without anything else on `develop`.
- `pick into release`, for a fix to an app release in progress.

If a pick does not apply, open the pull request against that branch instead.

## Services and web

A push to `develop` or `master`, a pick included, builds the services and web
it touched. As soon as it has built, the bot commits their versions to
[harbor-infra](https://code.futo.org/harbor/harbor-infra), which deploys
them: `develop`'s to dev, `master`'s to staging, where the web end-to-end
suite then runs. No app is built from `master`.

Production runs what harbor-infra promotes: its `apply` workflow, run by
hand, moves production to the commit staging runs, once staging is healthy at
it. Check staging before running it. Reverting the bot's commit in
harbor-infra rolls back. Nothing else changes what production runs.

## Apps and packages

An app release is a branch named for its version, such as `release/v2.30.0`.
To make one, run the `Start release` workflow and choose what to raise of the
last release's version: `minor` (the default), `patch` or `major`. You can
give the exact version instead. The branch is cut from `master`, so the apps
never get ahead of the services they talk to.

The new branch builds the staging apps, and the services and crates as
release candidates (`2.30.0-rc.g<commit>`), which are deployed nowhere. The
bot also opens the release pull request: the release branch into `develop`. It is the only pull request of the release, and its
description holds:

- the release notes, for the people using Harbor: what is new, in plain
  language. They are what the stores, the app's update sheet and the release
  will show.
- the changelog, for the people working on Harbor: the pull requests of the
  release, grouped by their `Changelog:` line.

Both follow the branch. As fixes are picked into it, the bot rewrites the
changelog, and the notes too, until someone edits the notes. Edit them in
the pull request's description, between the `notes` markers. From your first
edit they are yours: the bot leaves them alone and comments on the pull
request with each change that arrives afterwards, so you can add what users
should know of it.

The bot commits nothing to the release branch, so the pull request's checks
are those of your last push: its staging app builds.

The pull request stays open while the staging apps are tested. They carry
the branch's version.

Merging the pull request is the release. The bot commits the notes and the
changelog to `RELEASE_NOTES.md` and `CHANGELOG.md`, tags `v<version>` on the
release branch, and the tag builds the production apps and submits them to
the stores, publishes the production APK and its update manifest, the npm
packages, crates, Kotlin SDK and the service charts at that version, and
makes the release with those notes. The merge is also what brings the branch's fixes, the notes and the changelog
back to `develop`.

A patch release is a branch of its own, cut from the release it fixes: run
`Start release` with `patch`.

No version is committed anywhere else: between releases a build's version is
worked out from the last tag.
