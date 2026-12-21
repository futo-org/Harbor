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
| `deploy-<component>.yml` | push to `develop` or `master` touching the component, manual run | dev deploy from `develop`, staging deploy from `master` |
| `e2e-staging.yml` | push to `master`, manual run | the web suite against staging, then the deploy pull request |
| `release-branch.yml` | push to a `release/v*` branch | the release's notes and changelog, its pull request and its production apps, built but not submitted |
| `deploy-<app, browser-extension, docs>-production.yml` | manual | production build of the app, the extension or the docs |
| `release-tag.yml` | push to `master` touching `RELEASE_NOTES.md` | tags the merged release's version |
| `release.yml` | `v*` tags, made by `release-tag.yml` | packages, images, the release branch's apps to the stores, the release |

Shared steps are composite actions in `.forgejo/actions`; a job is a
container, a checkout and an action. `pr.yml` starts with `changes.mjs` (the
plan: which jobs run, from the changed paths) and builds missing CI images.

Rules:

- A `pr.yml` job runs when its paths changed, or an action or script it uses
  changed. A change to the workflow, or to what plans it, runs every job.
  Tags build everything.
- Web e2e runs on every PR. It uses the run's web and server images where
  the PR changed their sources, and the `staging` tag of each otherwise.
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

`develop` is where pull requests merge and what the `dev` channel runs;
`master` is what staging and production run.

`deploy-<component>.yml` runs on a push to `develop` (channel `dev`) or
`master` (channel `staging`) that touches the
component's paths (or the workflow and the actions it uses), and manually. A
service deploy builds the commit's image (the Rust services build their
binaries in a job of their own first; `web` and `verifier-bot`
first build the SDKs, and wasm when its copy is missing), packages and pushes
the component's chart as
`<next patch>-<ref>.g<sha>` with the commit as `appVersion`, then moves the
image and chart channel tags (`dev` or `staging`). helm-controller watches the
chart tag. `web` also uploads its bundle to the static bucket. `app` on
`master` builds the staging apps on EAS and submits them; `ios_e2e` runs the
iOS suite on the store build. On `develop` it builds the dev APK only
(`dev-apk` profile).
`browser-extension` builds the channel's extension for Chrome, Edge, Firefox
and Safari with the channel's services packaged in, and keeps the store zips
as the `browser-extension-<channel>` artifact; the mac runner wraps the Safari
build in an unsigned macOS app (`browser-extension-safari-<channel>`). Every
build is uploaded to the static bucket under `browser-extension/<channel>`, as
the APK is. The staging Chrome, Firefox and Edge zips are also submitted to
the stores that have a listing set up (Firefox as unlisted); dev and Safari
are not submitted. `e2e-staging.yml` runs the web suite against staging after
a push to `master`. The store listing deploys from `master`; `docs` deploys
to Cloudflare Pages from `develop`.

`deploy-app-production.yml` builds the production apps from `master`'s head
and submits them.
`deploy-browser-extension-production.yml` builds the production extension from
`master`'s head (`browser-extension-production` artifact), then submits and
uploads it the same way (`browser-extension/production`, Firefox as listed).

`node .forgejo/scripts/deployed.mjs` prints the commit each chart's `dev` and
`staging` tag pins, no login needed.

## Production

Production follows no tag. harbor-infra pins each service's and web's chart
version (`kubernetes/apps/prod`), and a change to that is a pull request
there.

When `e2e-staging.yml` passes, its last job runs `deploy-pr.mjs`, which opens
or rewrites the `deploy/production` pull request in harbor-infra: every chart
whose staging version differs, pinned to it, with the commits that brings
grouped by their `Changelog:` line. Merging it deploys; reverting the merge
rolls back. The branch is one rolling branch, not one per version: services
deploy on their own schedule, not a release's. The web bundle is uploaded to
the static bucket (`web/production`) before the pull request opens, as the
pods ask for it as soon as they roll.

## Releases

A release is a `release/v<version>` branch, made by hand from `master`:

```sh
git switch -c release/v2.30.0 origin/master && git push -u origin release/v2.30.0
```

`release-branch.yml` runs on every push to it:

- `release-pr.mjs` commits the version's section to two files and opens the
  pull request against `master`, with both in its description:
  - `RELEASE_NOTES.md`, for the people using Harbor (`release-notes.mjs`).
    Written once; edit it on the branch.
  - `CHANGELOG.md`, for the people working on it: the pull requests since the
    last `v*` tag, grouped by their `Changelog:` line as in the deploy pull
    request. Rewritten whenever the branch's commits change.
- The production apps are built on EAS at the branch's version: the Android
  bundle and the iOS app for the stores, and the APK. Nothing is submitted.
  `record-release-build.mjs` uploads the APK to the static bucket under its
  immutable name and records the three builds at
  `apk/production/releases/v<version>.json`. A push that changes only those
  two files builds nothing; any other push builds again and replaces the
  record.

Merging the pull request makes `release-tag.yml` tag `v<version>` at the merge
commit (`release-tag.mjs`: the version on top of `RELEASE_NOTES.md`, when it
has no tag). The tag starts `release.yml`, which builds no apps: it submits the
recorded store builds (`fetch-release-build.mjs`, `eas submit`), points
`apk/production/latest.json` and `harbor-latest.apk` at the recorded APK,
publishes the packages, tags the images and makes the Forgejo release with
the notes as merged. The stores release a submitted build themselves, as set
up in App Store Connect and the Play Console.

The apps are the branch's last build, not the merge commit's: merge the branch
without anything else landing on it. A `v*` tag pushed by hand has no recorded
builds and fails at the first job that needs them.

A release does not deploy services, and a deploy does not release.

## The bot

The pull requests, the notes commit and the tag are made as `harbor-bot`, the
account Renovate runs as, with its `HARBOR_CI_TOKEN`: harbor-infra mints it
(`futo-git/secrets`) and publishes it to Infisical `staging` and `prod`
`/ci/harbor`, which only protected refs read. A job's own token would not do:
it cannot reach harbor-infra, and nothing it pushes or tags starts a
workflow. `harbor-bot` is an org Owner, so its token could push to either
`master`; the scripts push only `deploy/production` and the release branch
they run on.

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
  for `develop`, `staging` and `prod` for `master` and tags.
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
the subjects of the commits since the previous `v*` tag (by version, as a
release may be tagged off `master`), dropping purely
technical changes. A `Changelog: <category>` line in the squash commit (from
the PR template, carried over by `default_merge_message/SQUASH_TEMPLATE.md`)
is passed along as a hint. They are the notes a release branch gets in
`RELEASE_NOTES.md`, and of every dev, staging and production app build between
releases (`apk-deploy` jobs, into the `latest.json` the app shows in its
update sheet), so a build's notes grow through the cycle and restart at each
release. A release (the Forgejo release and the Zulip announcement) takes its
version's section of `RELEASE_NOTES.md`, as merged, and has them written only
when there is none. If they cannot be written, the build still publishes with
the commit title.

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
