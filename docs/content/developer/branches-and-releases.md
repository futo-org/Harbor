---

title: Branches and Releases
sidebar_label: Branches and Releases
sidebar_position: 10
---

# Branches and Releases

How a change gets from a pull request to production. The CI itself is
described in
[`.forgejo/README.md`](https://code.futo.org/harbor/harbor/src/branch/develop/.forgejo/README.md).

## Environments

| Branch    | Environment  | How it gets there                                   |
| --------- | ------------ | --------------------------------------------------- |
| `develop` | `dev`        | Every merge deploys the components it touched       |
| `master`  | `staging`    | Every push deploys the components it touched        |
|           | `production` | Services and web: merging the deploy pull request   |
|           |              | Apps and packages: merging the release pull request |

The variants and where each one is installed from are in
[Apps and Variants](./apps-and-variants.md).

## Pull requests

Branch from `develop` and open the pull request against it. `PR / Complete`
is the required check.

A pull request is squashed into one commit, titled with the pull request's
title and number. That title is what the deploy pull request and
`CHANGELOG.md` list, so write it for someone deciding whether to deploy.

The description ends with a `Changelog:` line. It sorts the commit in the
deploy pull request and in `CHANGELOG.md`, and hints the release notes at
what matters to users:

| `Changelog:`      | Listed under     |
| ----------------- | ---------------- |
| `breaking-change` | Breaking changes |
| `feature`         | Features         |
| `enhancement`     | Improvements     |
| `security`        | Security         |
| `fix`             | Fixes            |
| `documentation`   | Documentation    |
| anything else     | Other            |

## To production

Services and web deploy on their own; the apps and packages go out with a
release. Both are pull requests opened by `harbor-bot`, the account Renovate
also runs as, and neither merges itself.

### Deploy: services and web

Once the web end-to-end suite passes on staging, the bot opens the
`deploy/production` pull request in
[harbor-infra](https://code.futo.org/harbor/harbor-infra), or updates the one
already open. It pins every production service and web to the version staging
runs and lists the commits that brings. Merging it deploys them; reverting
the merge rolls them back. Nothing else changes what production runs.

### Release: apps and packages

Pick the version and push a `release/v<version>` branch from `master`:

```sh
git switch -c release/v2.30.0 origin/master
git push -u origin release/v2.30.0
```

Two things happen on the branch:

- The bot commits the version's section to two files and opens the pull
  request against `master`:
  - `RELEASE_NOTES.md` is for the people using Harbor: what is new, in plain
    language. It is what the stores, the app's update sheet and the release
    show. It is written once, so edit it on the branch if it needs it.
  - `CHANGELOG.md` is for the people working on Harbor: the pull requests
    since the last release, grouped by their `Changelog:` line. It follows
    the branch's commits and is not edited by hand.
- The production apps are built: the store builds for Android and iOS, and
  the APK, which is uploaded but not yet offered as an update. Nothing goes to
  the stores. Pushing a fix to the branch builds them again; a change to
  those two files alone does not.

Merging the pull request is the release. It tags `v<version>`, and the tag:

- submits the branch's store builds to the App Store and Google Play, which
  release them on their own,
- points the production APK's update manifest (`latest.json`) at the
  branch's APK, so installed apps offer the update,
- publishes the npm packages, crates and Kotlin SDK, and makes the release
  with the notes.

No version is committed anywhere else: between releases a build's version is
worked out from the last tag.
