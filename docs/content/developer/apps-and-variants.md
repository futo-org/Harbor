---

title: Apps and Variants
sidebar_label: Apps and Variants
sidebar_position: 9
---

# Apps and Variants

Harbor is built in four variants. Each has its own name, ids and icon colour,
so all four install side by side on one device.

| Variant      | App            | Icon   | Talks to                      | Built from       |
| ------------ | -------------- | ------ | ----------------------------- | ---------------- |
| `local`      | Harbor Local   | Blue   | What `apps/harbor/.env` names | Your machine     |
| `dev`        | Harbor Dev     | Green  | `dev.harbor.social`           | `develop`        |
| `staging`    | Harbor Staging | Yellow | `staging.harbor.social`       | A release branch |
| `production` | Harbor         | Orange | `harbor.social`               | Release tags     |

The variant is `APP_VARIANT`, read by `apps/harbor/app.config.ts` and
`apps/harbor-browser-extension/wxt.config.ts`. The local scripts set `local`;
the `dev` and `staging` build profiles in `apps/harbor/eas.json` set theirs,
and a build with none is `production`. The icons come from
`tools/icons/icons.yaml`.

| Variant      | iOS bundle id and Android package | Play package                         | URL scheme       |
| ------------ | --------------------------------- | ------------------------------------ | ---------------- |
| `local`      | `org.futo.polycentric.local`      |                                      | `harbor.local`   |
| `dev`        | `org.futo.polycentric.dev`        |                                      | `harbor.dev`     |
| `staging`    | `org.futo.polycentric.staging`    | `org.futo.polycentric.staging.store` | `harbor.staging` |
| `production` | `org.futo.polycentric`            | `org.futo.polycentric.store`         | `harbor`         |

## Web

| Variant      | Where                                                  |
| ------------ | ------------------------------------------------------ |
| `local`      | `pnpm run:web`, on `http://localhost:8081`             |
| `dev`        | [dev.harbor.social](https://dev.harbor.social)         |
| `staging`    | [staging.harbor.social](https://staging.harbor.social) |
| `production` | [harbor.social](https://harbor.social)                 |

One image serves the three deployed sites; each reads its variant at runtime.

## Android

| Variant      | Where                                                                                                      |
| ------------ | ---------------------------------------------------------------------------------------------------------- |
| `local`      | `pnpm run:android` builds and installs the dev client                                                      |
| `dev`        | [APK](https://static.harbor.social/apk/dev/harbor-latest.apk)                                              |
| `staging`    | [APK](https://static.harbor.social/apk/staging/harbor-latest.apk), or Google Play's internal testing track |
| `production` | [APK](https://static.harbor.social/apk/production/harbor-latest.apk), or Google Play                       |

An APK updates itself from its own channel. A Play build is a separate
package, so it sits next to the APK of the same variant.

## iOS

| Variant      | Where                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------- |
| `local`      | `pnpm run:ios` for an attached device, `pnpm -C apps/harbor ios:simulator` for the simulator |
| `dev`        | TestFlight, as Harbor Dev                                                                    |
| `staging`    | TestFlight, as Harbor Staging                                                                |
| `production` | [TestFlight beta](https://testflight.apple.com/join/bZ8py7Ny)                                |

## Browser extension

| Variant      | Where                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------ |
| `local`      | `pnpm dev:chrome` or `pnpm dev:firefox` in `apps/harbor-browser-extension`                       |
| `dev`        | `https://static.harbor.social/browser-extension/dev/harbor-anywhere-latest-<browser>.zip`        |
| `staging`    | `https://static.harbor.social/browser-extension/staging/harbor-anywhere-latest-<browser>.zip`    |
| `production` | `https://static.harbor.social/browser-extension/production/harbor-anywhere-latest-<browser>.zip` |

`<browser>` is `chrome`, `edge`, `firefox` or `safari`. Staging and production
are also submitted to the browsers' stores.

## Build profiles

CI builds the native apps on EAS with the profiles in `apps/harbor/eas.json`.
Each reads the EAS environment of its cluster for the servers it talks to.

| Profile          | Variant      | EAS environment | Output                              |
| ---------------- | ------------ | --------------- | ----------------------------------- |
| `dev`            | `dev`        | `dev`           | iOS app for TestFlight              |
| `dev-apk`        | `dev`        | `dev`           | Android APK                         |
| `staging`        | `staging`    | `staging`       | iOS app and Android bundle for Play |
| `staging-apk`    | `staging`    | `staging`       | Android APK                         |
| `production`     | `production` | `prod`          | iOS app and Android bundle for Play |
| `production-apk` | `production` | `prod`          | Android APK                         |

The `local` variant reads no EAS environment.
