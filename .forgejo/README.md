# CI

Forgejo Actions. Images and charts go to `oci.futo.org/harbor`, JS
packages to npm, releases to Forgejo releases. Workflows, actions, scripts
and the CI toolchain images (`images/`) all live here.

## Workflows

| Workflow | Runs on | Does |
|---|---|---|
| `pr.yml` | pull requests | lint, package, image, browser extension and docs builds, unit, integration and e2e tests, docs preview |
| `pr-app.yml` | `PR / Build App` label on a PR, or `PR / Build App / Android APK`, `PR / Build App / Android AAB`, `PR / Build App / iOS` for one target | staging EAS builds |
| `pr-docs-cleanup.yml` | PR closed | remove the docs preview |
| `deploy-<service>.yml` | push to `develop` or a `release/v*` branch touching the service, manual run | dev deploy from `develop`, staging deploy from a release branch |
| `deploy-app.yml`, `deploy-browser-extension.yml` | push to `develop`, manual run on a release branch | the dev builds, the staging builds |
| `e2e-staging.yml` | push to a `release/v*` branch, manual run | the web suite against staging |
| `deploy-pr.yml` | push to a `release/v*` branch, manual run | the production deploy pull request in harbor-infra |
| `pick-into-release.yml` | push to `develop`, manual run | cherry-picks a labelled pull request onto the release branch |
| `deploy-<app, browser-extension, docs>-production.yml` | manual | production build of the app, the extension or the docs |
| `start-release.yml` | manual: a bump (minor, patch, major) or a version | pushes the `release/v<version>` branch |
| `release-branch.yml` | push to a `release/v*` branch | commits the release's notes and changelog to the branch and opens the release pull request into `develop`; keeps both up to the branch |
| `release-tag.yml` | push to `develop` touching `RELEASE_NOTES.md` | the release pull request merged: tags its version on the release branch |
| `release.yml` | `v*` and `app-*` tags, made by `release-tag.yml` | packages, images, production apps, the release |

The release and deploy pull request scripts are in `scripts/release` and
`scripts/deploy`. What they share (git as the bot, the Forgejo API, versions,
the release files, the commit log) is the `tools/git-tools` package, with its
tests (`node --test`).

Shared steps are composite actions in `.forgejo/actions`; a job is a
container, a checkout and an action. `pr.yml` starts with `changes.mjs` (the
plan: which jobs run, from the changed paths) and builds missing CI images.

Rules:

- A `pr.yml` job runs when its paths changed, or an action or script it uses
  changed. A change to the workflow, or to what plans it, runs every job.
  Tags build everything.
- A release pull request (a `release/v*` branch into `develop`) runs no job:
  the branch was built, deployed and tested on staging.
- Web e2e runs on every other PR. It uses the run's web and server images where
  the PR changed their sources, and the `dev` tag of each otherwise.
- Images are pushed as `<image>:<sha>`; every run builds the ones it needs
  and BuildKit's registry cache decides what that costs.
- The rs-core libraries (wasm, Android, iOS) are pushed as
  `ci/rs-core-<name>:<key>`, the key a hash of the sources that produce that
  library (`rs-core-libraries.sh`). A job takes the copy for its sources and
  builds the library only when there is none, so a squash commit shares its
  PR's copy and a copy for other sources is never used. Web and the verifier
  bot need only wasm, the app only Android and iOS.
- `pr.yml`'s last job, `Complete`, fails if any job in the run did. It is the
  required status check on `develop` (`PR / Complete (pull_request)`, set in
  harbor-infra `futo-git/org`), so a PR that ran nothing still reports.

## Deploys

Components: `server`, `moderation`, `push-notifications`, `grayjay-migrator`,
`scraper`, `verifier-bot`, `web`, `app`, `browser-extension`, `docs`.

`develop` is where pull requests merge and what the `dev` channel runs. A
`release/v<version>` branch, cut from `develop`, is what staging runs
and what production and the apps are released from ([Branches](#branches)).

`deploy-<service>.yml` runs on a push to `develop` (channel `dev`) or to a
release branch (channel `staging`) that touches the
component's paths (or the workflow and the actions it uses), and manually. A
service deploy builds the commit's image (the Rust services build their
binaries in a job of their own first; `web` and `verifier-bot`
first build the SDKs, and wasm when its copy is missing), packages and pushes
the component's chart as
`<next patch>-<ref>.g<sha>` with the commit as `appVersion`, then moves the
image and chart channel tags (`dev` or `staging`). helm-controller watches the
chart tag. `web` also uploads its bundle to the static bucket.

The apps do not build on a push to a release branch: a server fix should
reach staging without an EAS build. `app` on a push to `develop` builds the
dev APK only (`dev-apk` profile); run by hand on a release branch it builds
the staging apps on EAS and submits them, and `ios_e2e` runs the iOS suite on
the store build. `browser-extension` is triggered the same way and builds the channel's extension for Chrome, Edge, Firefox
and Safari with the channel's services packaged in, and keeps the store zips
as the `browser-extension-<channel>` artifact; the mac runner wraps the Safari
build in an unsigned macOS app (`browser-extension-safari-<channel>`). Every
build is uploaded to the static bucket under `browser-extension/<channel>`, as
the APK is. The staging Chrome, Firefox and Edge zips are also submitted to
the stores that have a listing set up (Firefox as unlisted); dev and Safari
are not submitted. `e2e-staging.yml` runs the web suite against staging after
a push to a release branch. The store listing deploys from a release branch;
`docs` deploys to Cloudflare Pages from `develop`.

`deploy-app-production.yml`, run on a release branch, builds the production
apps from its head and submits them.
`deploy-browser-extension-production.yml` builds the production extension from
a release branch's head (`browser-extension-production` artifact), then submits and
uploads it the same way (`browser-extension/production`, Firefox as listed).

`node .forgejo/scripts/deployed.mjs` prints the commit each chart's `dev` and
`staging` tag pins, no login needed.

## Production

Production follows no tag. harbor-infra pins each service's and web's chart
version (`kubernetes/apps/prod`), and a change to that is a pull request
there.

`deploy-pr.yml` runs on every push to a release branch. It waits for that
push's staging deploys to finish building (`wait-staging-deploys.mjs`), not
for staging to roll out or for `e2e-staging.yml`, then runs `deploy-pr.mjs`,
which opens or rewrites the `deploy/production` pull request in harbor-infra:
every chart whose staging version differs, pinned to it, with the commits
that brings grouped by their `Changelog:` line. An app that has followed its
base's tag until then gets the patch that pins it. Merging it deploys;
reverting the merge rolls back. Whether staging is good is for whoever merges to judge:
the pull request is there before e2e has run. No app is built or released by
any of this.

The web pods' HTML names its scripts, styles and images in the static bucket
under the environment's own path (`HARBOR_STATIC_ASSETS_URL`), so the job
first uploads the bundle staging runs to `web/production`. Nothing here runs
when the pull request merges, so the files have to be there already; they are
content-hashed, so the pods running now are unaffected.

## Branches

`develop` takes every pull request and never waits for a release. A release
is a `release/v<version>` branch cut from it, named for the version it
releases ([Releases](#releases)).

A fix goes into `develop` first, like anything else. With the `pick into
release` label on its pull request when it merges, `pick-into-release.mjs`
cherry-picks the merge commit onto the newest release branch and comments the
outcome on the pull request. Labelled too late, run `pick-into-release.yml` by
hand with the pull request's number. When the pick does not apply, or the fix
cannot go through `develop` first, open the pull request against the release
branch.

The release branch comes back to `develop` once, as the release pull
request: its notes and changelog, and whatever was fixed on it directly. What
was picked from `develop` is in both already.

## Releases

A release is a `release/v<version>` branch. Run `start-release.yml` to make
it: choose what to raise of the last release's version (`minor` by default,
`patch` or `major`), or give the version outright. `start-release.mjs` pushes
the branch, from `develop`, or for a patch from the release it fixes. Pushing
such a branch by hand does the same:

```sh
git switch -c release/v2.30.0 origin/develop && git push -u origin release/v2.30.0
```

That push deploys every service and web to staging, runs e2e there and opens
the production deploy pull request. `release-branch.mjs` also:

- commits the version's section to two files on the branch:
  `RELEASE_NOTES.md`, for the people using Harbor (`release-notes.mjs`), and
  `CHANGELOG.md`, for the people working on it: the pull requests since the
  previous release, grouped by their `Changelog:` line.
- opens the release pull request, the release branch into `develop`. It is
  the only pull request of a release.

Every push to the branch, a pick included, runs the script again:

- The changelog is rewritten from the branch's commits.
- The notes are written again when the branch has gained a change, for as
  long as the bot was the last to touch `RELEASE_NOTES.md`. Edit them on the
  branch and they are yours: they are not rewritten after that, and each
  change the branch gains later is listed in a comment on the pull request,
  for you to add what users should know of it. Delete the version's section
  to have them written afresh.

A push of only those two files deploys and tests nothing. The staging apps
built on the branch carry its version (`tools/expo/resolve-version.js`).

Once production runs the release branch's services, merge the release pull
request. `release-tag.yml` sees a version on top of `develop`'s
`RELEASE_NOTES.md` that has no tag and tags it (`release-tag.mjs`), on the
head of the merged branch and not on `develop`'s merge commit: the tag is
what was built and tested.

The tag starts `release.yml`: it builds the production apps and submits them
to the stores, publishes the APK with its update manifest, the npm packages,
crates and Kotlin SDK, tags the images and makes the Forgejo release. The
notes it uses everywhere (the release, the Zulip announcement, the APK's
`latest.json`) are the version's section of `RELEASE_NOTES.md` on the branch;
the release's description also lists the section of `CHANGELOG.md`. A `v*`
tag pushed by hand, with no section, has both written at that moment instead.

A patch release is a branch of its own, cut from the release it fixes:
`start-release.yml` with `patch`, or `git switch -c release/v2.30.1 v2.30.0`.

A release does not deploy services, and a deploy does not release.

## The bot

The deploy and release pull requests, the picks, the notes commits and the
release tag are made as `harbor-bot`, the account Renovate runs as, with its
`HARBOR_CI_TOKEN`: harbor-infra mints it (`futo-git/secrets`) and publishes
it to Infisical `staging` and `prod` `/ci/harbor`, which only `develop`, the
release branches and the release tags read. A job's own token would not do:
it cannot reach harbor-infra, and nothing it pushes or tags starts a
workflow. `harbor-bot` is an org Owner, so its token could push anywhere; the
scripts push only `deploy/production` in harbor-infra and the release
branches here.

## Runners

Repository variables with defaults: `CI_RUNNER` (`docker`), `CI_RUNNER_MACOS`
(`macos`), `CI_RUNNER_IOS_DEVICE` (`ios-device`), `CI_NODE_IMAGE`
(`node:26-bookworm`), `CI_TOOLS_IMAGE` (`node:26-alpine`), `CI_REGISTRY`.

The docker runner must mount the docker socket into job containers (compose
integration tests, service containers, the CI image builds). The mac
runners are the Tart VM (`ios-build`) and the device mac with the ad-hoc
profile and Maestro (`ios-e2e`).

## Secrets and variables

Provisioned by harbor-infra (`futo-git/ci_values`, `ci_variables`).

- `REGISTRY_USER`, `REGISTRY_TOKEN`: zot API key of the CI user.
- `EXPO_TOKEN`, `OPEN_ROUTER_API_TOKEN`, `CLOUDFLARE_API_TOKEN`,
  `CLOUDFLARE_ACCOUNT_ID`,
  `VERIFIER_BOT_ENV_VARS` (base64 `.env`).
- `ZULIP_BOT_EMAIL` (variable), `ZULIP_BOT_API_KEY`: the bot that posts
  releases to `#harbor > releases` and e2e-staging outcomes to
  `#harbor-alerts`.
- `STATIC_S3_ENDPOINT`, `STATIC_S3_ACCESS_KEY_ID`,
  `STATIC_S3_SECRET_ACCESS_KEY`; variables `STATIC_S3_BUCKET`,
  `STATIC_PUBLIC_BASE_URL`.
- Infisical environments (`/ci/harbor`): `global` for pull requests, `dev`
  for `develop`, `staging` and `prod` for the release branches and tags.
- Browser extension stores, read from Infisical (`staging` and `prod`
  `/ci/harbor`, entered in its UI) under the names `wxt submit` reads, each
  store skipped until its listing is set. Chrome: `CHROME_EXTENSION_ID`,
  `CHROME_PUBLISHER_ID`, `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL`,
  `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY` (the last two default to the account
  in `GOOGLE_APIS_SERVICE_ACCOUNT_JSON`). Firefox: `FIREFOX_JWT_ISSUER`,
  `FIREFOX_JWT_SECRET`. Edge: `EDGE_PRODUCT_ID`, `EDGE_CLIENT_ID`,
  `EDGE_API_KEY`.
- `SCCACHE_R2_ENDPOINT`, `SCCACHE_R2_ACCESS_KEY_ID`,
  `SCCACHE_R2_SECRET_ACCESS_KEY`; variable `SCCACHE_R2_BUCKET`.
- Variables `EXPO_PUBLIC_HARBOR_SEED_SERVERS`,
  `EXPO_PUBLIC_HARBOR_VERIFIER_SERVERS`.

## Caching

Runners are ephemeral, so `actions/cache` is useless. `r2-cache` keeps
tarballs in the R2 bucket: each Rust job's cargo registry and `target/`
(keyed by rustc version and Cargo files), plus Gradle. sccache covers the
crates that still compile.

Image builds run rootless BuildKit inside the job container (`ci/buildkit`,
`buildctl-daemonless.sh`), no docker daemon involved, so nothing survives the
job. Layers are pushed zstd-compressed. No image compiles or installs in
BuildKit: a job in the language's image builds what the Dockerfile's build
stage would, `rust-binaries` in `ci/rust` (the `r2-cache` target and
sccache, with a `--timings` report kept as an artifact) and `js-build` in the
node image (`pnpm deploy` plus the build output), and uploads it as one
tarball (`stage-artifact`). `service-image`'s `stage-artifact` input puts that
in place of the `stage` (`builder` for Rust, `build` for web, scraper and
verifier bot) as a named context, so only the runtime stage runs. Its layers (apt installs such as Chromium) are reused through
cache metadata inlined in the `:staging` image, with no separate cache
upload. Local builds still run every stage. Rootless BuildKit needs the
runner to start job containers with seccomp and AppArmor unconfined
(harbor-ops runner config).

## Release notes

`release-notes.mjs` has Claude (via OpenRouter) write user-facing notes from
the subjects of the commits since the previous `v*` tag (by version, as
releases are tagged on their own branches), dropping purely
technical changes. A `Changelog: <category>` line in the squash commit (from
the PR template, carried over by `default_merge_message/SQUASH_TEMPLATE.md`)
is passed along as a hint. They are the notes a release pull request starts
from, and those of every dev, staging and production app build between
releases (`apk-deploy` jobs, into the `latest.json` the
app shows in its update sheet), so a build's notes grow through the cycle
and restart at each release. If they cannot be written, the build still
publishes with the commit title.

## Forgejo notes

- Artifacts need `forgejo/upload-artifact@v4` and
  `forgejo/download-artifact@v4`, and stay inside one workflow run.
- A job's `if` is evaluated by the runner, so a skipped job on a label with
  no online runner waits forever.
- An empty matrix creates no job and blocks anything that `needs` it.
- No `workflow_run` event, so a deploy cannot follow a CI run; it checks the
  registry for the commit's image instead.
- Cancelling a job (including through `concurrency: cancel-in-progress`)
  doesn't stop it on an ephemeral runner: it runs every remaining step to the
  end, side effects included, with its logs and artifacts dropped
  ([forgejo#14589](https://codeberg.org/forgejo/forgejo/issues/14589)). A
  step with side effects in a cancellable workflow checks its own run's status
  first (`isRunCancelled` in `post-e2e-staging-outcome.mjs`).
