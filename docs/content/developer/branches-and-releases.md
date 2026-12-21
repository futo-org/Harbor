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

| Branch                     | What it is                         | Runs as   |
| -------------------------- | ---------------------------------- | --------- |
| `develop`                  | Where every pull request merges    | `dev`     |
| `release/v<major>.<minor>` | A release line, cut from `develop` | `staging` |

The variants and where each one is installed from are in
[Apps and Variants](./apps-and-variants.md).

`develop` never waits for a release. A release line is a branch cut from it:

```sh
git switch -c release/v2.30 origin/develop
git push -u origin release/v2.30
```

The next line is a new branch from `develop`; the old one is left as it is.
Nothing merges back from a release branch.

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
open the pull request against the release branch instead. The bot then opens
a pull request that brings it to `develop`, so the next release has it too.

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

The staging apps are built from a release branch by running the `Deploy app`
workflow on it by hand.

A release starts as a pull request, so the notes can be changed before
anything goes out. Once production runs the release branch's services, run
the `Prepare release` workflow on the branch and give it the version, such as
`2.30.0`. The bot opens a pull request into the release branch that adds the
version's section to two files:

- `RELEASE_NOTES.md`, for the people using Harbor: what is new, in plain
  language. Edit it in the pull request until it reads right. It is what the
  stores, the app's update sheet and the release will show.
- `CHANGELOG.md`, for the people working on Harbor: the pull requests of the
  release, grouped by their `Changelog:` line.

Merging the pull request is the release. It tags `v<version>`, and the tag
builds the production apps and submits them to the stores, publishes the
production APK and its update manifest, the npm packages, crates and Kotlin
SDK, and makes the release with those notes. The bot also commits the two
files' new sections to `develop`. A patch release is the same again on the
same branch.

No version is committed anywhere else: between releases a build's version is
worked out from the last tag.
