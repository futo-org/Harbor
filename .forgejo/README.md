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
| `deploy.yml` | push to `develop`, `master` or a `release/v*` branch, manual run (changes or everything) | builds the services and web that changed and pins their charts in harbor-infra: dev from `develop`, staging from `master`; release candidates from a release branch |
| `deploy-app.yml`, `deploy-browser-extension.yml` | push to `develop` or a `release/v*` branch touching the app, manual run | the dev builds from `develop`, the staging builds from a release branch |
| `e2e-staging.yml` | push to `master`, manual run | the web suite against staging |
| `pick.yml` | push to `develop`, manual run | cherry-picks a labelled pull request onto `master` or the release branch |
| `deploy-<app, browser-extension, docs>-production.yml` | manual | production build of the app, the extension or the docs |
| `back-merge.yml` | push to `master`, manual run | merges `master` back into `develop` when it has commits `develop` lacks |
| `start-release.yml` | manual: a bump (minor, patch, major) or a version | pushes the `release/v<version>` branch, from `master` |
| `release-branch.yml` | push to a `release/v*` branch | drafts the version's release and keeps its notes and changelog up to the branch; packages the crates as a release candidate |
| `publish-release.yml` | manual, on a `release/v*` branch | tags the branch's head `v<version>` |
| `release.yml` | `v*` and `app-*` tags; `publish-release.yml` makes the `v*` one | packages, images, production apps, then publishes the draft release |

The release and deploy scripts are in `scripts/release` and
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
- A pull request of what was built and tested already runs no job: `develop`
  into `master`, and a `release/v*` branch into `develop`.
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

`develop` is where pull requests merge and what the `dev` channel runs.
`master` is what staging's services and web run and what production is
promoted from. The apps are released from a `release/v<version>` branch
([Branches](#branches)).

`deploy.yml` runs on every push to `develop` (channel `dev`) or `master`
(channel `staging`), and manually. Its plan job (`scripts/deploy/plan.mjs`)
picks the services to build: the ones whose paths
(`scripts/deploy/lib/services.mjs`) changed since the commit their channel's
chart was built from, so a cancelled or failed run's work is picked up by the
next. A manual run takes `changes`, the same, or `everything`.

A service's publish job builds the commit's image (the Rust services build their
binaries together in one job first; `web` and `verifier-bot` first build the
SDKs, and wasm when its copy is missing), packages and pushes the component's
chart as `<next patch>-<ref>.g<sha>` with the commit as `appVersion`, then
moves the image and chart channel tags (`dev` or `staging`). No cluster
follows those tags: each runs the version harbor-infra pins (below).

On a release branch a service is published as a release candidate and not
deployed: the
image and the chart as `<version>-rc.g<sha>`, tagged with that and nothing
else, so no cluster picks them up. `release-branch.yml` packages the crates at
the same version, as an artifact. The release itself publishes every chart
and the crates at its version and tags the images with it.

The apps never build from `master`, so services and web ship without them.
`app` on `develop` builds the dev APK only (`dev-apk` profile); on a release
branch it builds the staging apps on EAS and submits them, and `ios_e2e` runs the iOS suite on the store
build. `browser-extension` builds the channel's extension for Chrome, Edge, Firefox
and Safari with the channel's services packaged in, and keeps the store zips
as the `browser-extension-<channel>` artifact; the mac runner wraps the Safari
build in an unsigned macOS app (`browser-extension-safari-<channel>`). Every
build is uploaded to the static bucket under `browser-extension/<channel>`, as
the APK is. The staging Chrome, Firefox and Edge zips are also submitted to
the stores that have a listing set up (Firefox as unlisted); dev and Safari
are not submitted. `e2e-staging.yml` runs the web suite against staging after
a push to `master`. The store listing deploys from a release branch;
`docs` deploys to Cloudflare Pages from `develop`.

`deploy-app-production.yml`, run on a release branch, builds the production
apps from its head and submits them.
`deploy-browser-extension-production.yml` builds the production extension from
a release branch's head (`browser-extension-production` artifact), then submits and
uploads it the same way (`browser-extension/production`, Firefox as listed).

`node .forgejo/scripts/deployed.mjs` prints the commit each chart's `dev` and
`staging` tag pins, no login needed.

## Deploying

Every cluster runs the chart versions harbor-infra pins, at the harbor-infra
commit the cluster is on: dev its own (`kubernetes/apps/dev/<app>`), staging
and production the base's (`kubernetes/apps/base/<app>/ocirepository.yaml`).

The last job of `deploy.yml`, after every service of the run has built, runs
`pin-charts.mjs`, which commits to harbor-infra's `master` every chart of the
branch's channel that has a newer version, with the commits that brings
grouped by their `Changelog:` line. harbor-infra's own CI takes it from
there: it rolls the commit out to dev and staging, and its `apply` workflow,
run by hand, promotes the commit staging runs to production once staging is
healthy at it. Before each rollout it puts the web bundle in the static
bucket for that environment; nothing here writes it. Reverting the pin commit
rolls back. No app is built or released by any of this.

## Branches

| Branch | Holds | Gets changes by |
|---|---|---|
| `develop` | all work; never waits for a deploy or a release | pull requests |
| `master` | what staging's services and web run, and production once harbor-infra promotes it | a `develop` into `master` pull request, or a pick |
| `release/v<version>` | an app release in progress | being cut from `master`, then picks |

Send `develop` to staging with a pull request into `master`. It is squashed
like any other, and the squash is a commit `develop` does not have, so
`back-merge.yml` then merges `master` back into `develop` as the bot
(`tools/git-tools/bin/back-merge.js`). That keeps a shared history: the next pull request holds
only what is new and does not conflict. A fix made on `master` comes back the
same way. If the merge conflicts the job fails: merge `master` into `develop`
by hand.

A fix goes into `develop` first, like anything else, and never makes it wait:
label its pull request before merging and `pick.mjs` cherry-picks the merge
commit, then comments the outcome on the pull request.

- `pick into master`: onto `master`, for a service or web fix. It deploys to
  staging, and to production at the next promotion, without the rest of
  `develop`.
- `pick into release`: onto the newest release branch, for a fix to an app
  release in progress.

Labelled too late, run `pick.yml` by hand with the pull request's number.
When a pick does not apply, open the pull request against the branch itself.

A release branch is not merged back. What was fixed on it directly goes to
`develop` as a pull request of its own.

## Releases

A release of the apps is a `release/v<version>` branch. Run
`start-release.yml` to make it: choose what to raise of the last release's
version (`minor` by default, `patch` or `major`), or give the version
outright. `start-release.mjs` pushes the branch, from `master`, so the apps
never get ahead of the services, or for a patch from the release it fixes.

That push builds the staging apps and the release candidates of the services
and crates. `release-branch.mjs` also drafts the version's release in
Forgejo, set to tag the branch. Its description holds:

- the notes, for the people using Harbor (`release-notes.mjs`);
- the changelog, for the people working on it: the pull requests since the
  previous release, grouped by their `Changelog:` line.

The bot commits nothing to the branch. Every push to the branch, a pick
included, runs the script again:

- The changelog is rewritten from the branch's commits.
- The notes are written again when the branch has gained a change, until
  someone edits them in the draft. From then on they are left alone, and the
  changes the branch gains later are listed under them, for you to add what
  users should know of them.

The staging apps built on the branch carry its version
(`tools/expo/resolve-version.js`).

Once the staging apps are good, run `publish-release.yml` on the branch. It
tags the branch's head as `v<version>`: what was built and tested. The branch
is not merged anywhere; a fix made on it and wanted elsewhere is a pull
request of its own.

The tag starts `release.yml`: it builds the production apps and submits them
to the stores, publishes the APK with its update manifest, the npm packages,
crates and Kotlin SDK and publishes the charts. Each chart is published as
`<version>` and its image tagged `v<version>`. The chart runs the image the
release built (server and web), else the newest one its release branch built
for that service (`released-image.mjs`). The notes it uses everywhere (the
release, the Zulip announcement, the APK's `latest.json`) are the draft's;
the release's description also lists the changelog.

Its last job publishes the draft, with the APK, the Kotlin SDK and the crates
attached. So the release stays a draft until everything is out and the apps
are submitted, and a run that failed leaves it one: run its failed jobs
again. A `v*` tag pushed by hand, with no draft, has its notes written and
its release created at that moment instead.
`RELEASE_NOTES.md` and `CHANGELOG.md` hold the releases up to v2.29.0 and are
no longer written.

A patch release is a branch of its own, cut from the release it fixes:
`start-release.yml` with `patch`.

A release does not deploy services, and a deploy does not release. It does
renumber them: a chart is numbered after the highest release, so `release.yml`
ends by running `deploy.yml` on `develop` and `master`, whose plan lists the
charts still numbered after the release before. The `renumber` job publishes
each again as `<next patch>-<ref>.g<sha>` of the commit it was built from,
with the image it has, and the pin follows. Dev and staging then show the
release's number, and production at its next promotion, with nothing rebuilt.

## The bot

The chart pins in harbor-infra, the draft release and the picks are made as `harbor-bot`, the account Renovate runs as, with its
`HARBOR_CI_TOKEN`: harbor-infra mints it (`futo-git/secrets`) and publishes
it to Infisical `staging` and `prod` `/ci/harbor`, which only `develop`, `master`, the
release branches and the release tags read. A job's own token would not do:
it cannot reach harbor-infra, and nothing it pushes or tags starts a
workflow. `harbor-bot` is an org Owner, so its token could push anywhere; the
scripts push only the chart pins to harbor-infra's `master` and, here, a new
release branch, `develop` when merging `master` back into it, a pick to `master` or a release branch, a release's tag and
its two files to `develop`.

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
  for `develop`, `staging` and `prod` for `master`, the release branches and
  tags.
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
is passed along as a hint. They are the notes a draft release starts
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
