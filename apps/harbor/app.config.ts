import type { ConfigContext, ExpoConfig } from 'expo/config';
import fs from 'fs';
// Written by tools/icons/generate-icons.ts from icons.yaml
import accentByVariant from './src/common/assets/images/app-icons/variant-accents.json';

const { version: PKG_VERSION } = require('./package.json');
const { appLinks } = require('./appLinks');

// 'local' | 'dev' | 'staging' | 'production'. Dev and staging come from the
// eas.json profile env; local from the local scripts.
const VARIANT = process.env.APP_VARIANT ?? 'production';

// 'apk' | 'store'. Store builds (Play/App Store) must not self-update —
// Play App Signing uses a different certificate, so a sideloaded APK
// can never install over them.
const DISTRIBUTION = process.env.APP_DISTRIBUTION ?? 'apk';
// 'server' | 'static'. See `web.output` below.
const WEB_OUTPUT =
  process.env.HARBOR_WEB_OUTPUT === 'static' ? 'static' : 'server';
const IS_LOCAL = VARIANT === 'local';
const IS_DEV = VARIANT === 'dev';
const IS_STAGING = VARIANT === 'staging';

// Unknown variants fall back to production
const { name: NAME, suffix: SUFFIX } = IS_LOCAL
  ? { name: 'Harbor Local', suffix: 'local' }
  : IS_DEV
    ? { name: 'Harbor Dev', suffix: 'dev' }
    : IS_STAGING
      ? { name: 'Harbor Staging', suffix: 'staging' }
      : { name: 'Harbor', suffix: '' };

const ID = SUFFIX ? `org.futo.polycentric.${SUFFIX}` : 'org.futo.polycentric';
const SCHEME = SUFFIX ? `harbor.${SUFFIX}` : 'harbor';
const ICON_SUFFIX = SUFFIX ? `-${SUFFIX}` : '';
// Unknown variants fall back to production, like the values above
const ACCENT =
  (accentByVariant as Record<string, string | undefined>)[VARIANT] ??
  accentByVariant.production;

// Web host whose links open this app (none for local: verification needs a
// public HTTPS domain). Claims the whole host; appLinks.js excludes paths.
const APP_LINK_HOST: string | undefined = appLinks[VARIANT]?.host;

// Play builds get their own package so the store channel can never
// entangle with sideloaded installs (versionCodes and signatures stay
// fully independent). iOS keeps `ID` — the App Store app is bound to it.
const ANDROID_ID =
  !IS_LOCAL && !IS_DEV && DISTRIBUTION === 'store' ? `${ID}.store` : ID;

const GOOGLE_SERVICES_FILE =
  process.env.GOOGLE_SERVICES_JSON ?? './google-services.json';
// The google-services gradle plugin fails the build when the file has no
// entry for the package, so skip it for uncovered variants.
const HAS_GOOGLE_SERVICES = (() => {
  try {
    const config = JSON.parse(fs.readFileSync(GOOGLE_SERVICES_FILE, 'utf8'));

    return (config.client ?? []).some(
      (client: {
        client_info?: { android_client_info?: { package_name?: string } };
      }) =>
        client.client_info?.android_client_info?.package_name === ANDROID_ID,
    );
  } catch {
    return false;
  }
})();

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: NAME,
  slug: 'polycentric',
  version: process.env.APP_VERSION || PKG_VERSION || '0.0.1',
  orientation: 'default',
  scheme: SCHEME,
  web: {
    // Rendered on request, so each URL is served with its own metadata
    // (`generateMetadata` in the routes). The browser extension packages
    // exported HTML, so its build asks for `static`.
    output: WEB_OUTPUT,
  },
  userInterfaceStyle: 'automatic',
  ios: {
    // An Icon Composer bundle: Xcode renders the Liquid Glass icon and the flat
    // ones for older iOS from it
    icon: `./src/common/assets/images/app-icons/ios-icon${ICON_SUFFIX}.icon`,
    supportsTablet: true,
    bundleIdentifier: ID,
    ...(APP_LINK_HOST && { associatedDomains: [`applinks:${APP_LINK_HOST}`] }),
    infoPlist: {
      NSCameraUsageDescription: '$(PRODUCT_NAME) needs access to your Camera.',
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    adaptiveIcon: {
      foregroundImage: `./src/common/assets/images/app-icons/android-icon-foreground${ICON_SUFFIX}.png`,
      monochromeImage:
        './src/common/assets/images/app-icons/android-icon-monochrome.png',
      backgroundImage: `./src/common/assets/images/app-icons/android-icon-background${ICON_SUFFIX}.png`,
    },
    package: ANDROID_ID,
    permissions: [
      'android.permission.CAMERA',
      // Self-updater hands downloaded APKs to the system installer.
      ...(DISTRIBUTION === 'store'
        ? []
        : ['android.permission.REQUEST_INSTALL_PACKAGES']),
    ],
    // expo-media-library always declares it, but the app never reads the
    // photo library
    blockedPermissions: ['android.permission.READ_MEDIA_VISUAL_USER_SELECTED'],
    ...(HAS_GOOGLE_SERVICES && { googleServicesFile: GOOGLE_SERVICES_FILE }),
    ...(APP_LINK_HOST && {
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [{ scheme: 'https', host: APP_LINK_HOST }],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    }),
  },
  plugins: [
    [
      'expo-router',
      {
        origin: 'https://harbor.social',
        // Keeps the dist/client + dist/server layout that server.js serves
        apiRoutes: true,
        // On by default for web since SDK 58. Each route renders its own
        // sidebars (`Screen`), so the first visit to a route blanks the whole
        // page while its chunk loads, not just the content column
        asyncRoutes: { web: false },
      },
    ],
    [
      'expo-splash-screen',
      {
        image: './src/common/assets/images/app-icons/splash-icon.png',
        // The full 288 dp canvas of the Android 12 splash icon
        imageWidth: 288,
        resizeMode: 'contain',
        // splash-icon.png is only drawn over production's accent
        backgroundColor: accentByVariant.production,
        dark: {
          image: './src/common/assets/images/app-icons/splash-icon-dark.png',
          // palette.neutral_1000, the app's dark background
          backgroundColor: '#0E1015',
        },
      },
    ],
    [
      'expo-font',
      {
        // On iOS, `Text` picks each weight of the variable fonts by its
        // PostScript name (`NotoSans-SemiBold`, see `NATIVE_FONTS`), which a
        // variable font gives each of its named instances, and Twemoji by its
        // family name. The upstream NotoSansMono.ttf names no instances; the
        // names were added by running this in apps/harbor:
        // uv run --with fonttools python -c "from fontTools.ttLib import TTFont; f = TTFont('public/fonts/NotoSansMono.ttf', recalcTimestamp=False); [setattr(i, 'postscriptNameID', f['name'].addMultilingualName({'en': 'NotoSansMono-' + f['name'].getDebugName(i.subfamilyNameID)}, mac=False)) for i in f['fvar'].instances]; f.save('public/fonts/NotoSansMono.ttf')"
        ios: {
          fonts: [
            './public/fonts/NotoSans.ttf',
            './public/fonts/NotoSansMono.ttf',
            './src/common/assets/fonts/Twemoji.ttf',
          ],
        },
        android: {
          fonts: [
            // Each weight of the variable fonts is instanced once, at startup,
            // as a family named like its iOS PostScript name.
            ...(['NotoSans', 'NotoSansMono'] as const).flatMap((font) =>
              (
                [
                  ['Regular', 400],
                  ['SemiBold', 600],
                  ['Bold', 700],
                ] as const
              ).map(([face, weight]) => ({
                fontFamily: `${font}-${face}`,
                path: `./public/fonts/${font}.ttf`,
                fontDefinitions: [{ weight }],
              })),
            ),
            './src/common/assets/fonts/Twemoji.ttf',
            // The bitmap build is for Android 7-9 (see `twemojiFontFamily`).
            './src/common/assets/fonts/TwemojiCbdt.ttf',
          ],
        },
      },
    ],
    'expo-sqlite',
    'expo-web-browser',
    [
      'expo-sharing',
      {
        // "Share to Harbor": what the share sheet offers Harbor for
        ios: {
          enabled: true,
          activationRule: {
            supportsText: true,
            supportsWebUrlWithMaxCount: 1,
            // MAX_ATTACHMENTS in the composer
            supportsImageWithMaxCount: 4,
          },
        },
        android: {
          enabled: true,
          singleShareMimeTypes: ['text/plain', 'image/*'],
          multipleShareMimeTypes: ['image/*'],
        },
      },
    ],
    [
      'expo-media-library',
      {
        // The image viewer only adds photos, with write-only access
        photosPermission: false,
        savePhotosPermission:
          'Allow $(PRODUCT_NAME) to save images to your photo library.',
        granularPermissions: [],
      },
    ],
    [
      'expo-dev-client',
      {
        launchMode: 'most-recent',
        // The generated scheme is slug-based, so all variants would claim it.
        addGeneratedScheme: false,
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          buildArchs: ['arm64-v8a'],
          // Needed for local Release builds to be able to talk to
          // http:// local servers on a LAN IP (e.g. for running e2e tests locally)
          usesCleartextTraffic: IS_LOCAL,
        },
        ios: {
          ccacheEnabled: true,
        },
      },
    ],
    'expo-image',
    [
      'expo-notifications',
      {
        icon: './src/common/assets/images/app-icons/android-notification-icon.png',
        color: ACCENT,
      },
    ],
    [
      'expo-screen-orientation',
      {
        initialOrientation: 'DEFAULT',
      },
    ],
    'expo-video',
    [
      'expo-secure-store',
      {
        // Configures the android backup system to respect `THIS_DEVICE_ONLY`
        // secrets.
        configureAndroidBackup: true,
      },
    ],
    './plugins/withDisableForceDark',
    './plugins/withDisableEmojiCompat',
    './plugins/withMinimalWindowControls',
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    router: {},
    variant: VARIANT,
    distribution: DISTRIBUTION,
    eas: {
      projectId: '4db035ec-2de9-448a-a6cf-07347d6ae8b9',
    },
  },
  owner: 'futo-org',
});
