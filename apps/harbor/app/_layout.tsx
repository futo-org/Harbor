import { ActionMenuSheet } from '@/src/common/components/ActionMenu/ActionMenuSheet';
import { hideBootSkeleton } from '@/src/common/components/layout/BootSkeleton';
import { NavDrawer } from '@/src/common/components/layout/nav/drawer/NavDrawer';
import { Toaster } from '@/src/common/components/toast/Toaster';
import { Routes } from '@/src/common/constants/routes';
import { useResyncTitleOnPopstate } from '@/src/common/lib/navigation/useResyncTitleOnPopstate';
import { usePolycentricContext } from '@/src/common/lib/polycentric-hooks/context';
import { PolycentricProvider } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { renderScreenWithSplashHide } from '@/src/common/lib/renderScreenWithSplashHide';
import { LinkPreviewsProvider } from '@/src/common/link-previews/provider';
import { ThemeProvider, useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { APP_VARIANT } from '@/src/common/util/application';
import { isBrowserExtension, isWeb } from '@/src/common/util/platform';
import { extensionScreenLayout } from '@/src/features/anywhere/browser-extension/lib/extension-screen-layout';
import { ExtensionLoginSheet } from '@/src/features/anywhere/ExtensionLoginSheet';
import { useExtensionNavigation } from '@/src/features/anywhere/hooks/useExtensionNavigation';
import { AppUpdater } from '@/src/features/core/apk-update/AppUpdater';
import { EventInfoSheet } from '@/src/features/core/event-info/EventInfoSheet';
import { AuthGateSheet } from '@/src/features/core/identity/AuthGateSheet';
import ModerationStatusPrefetch from '@/src/features/moderation/ModerationStatusPrefetch';
import { ModerationWarningSheet } from '@/src/features/moderation/ModerationWarningSheet';
import { ReportSheet } from '@/src/features/moderation/ReportSheet';
import { PostScreenshotHost } from '@/src/features/post/screenshot/PostScreenshotHost';
import { EmojiPickerSheet } from '@/src/features/reaction/EmojiPickerSheet';
import { ReactionDetailsSheet } from '@/src/features/reaction/ReactionDetailsSheet';
import { LoggedOutShareNotice } from '@/src/features/share-intake/LoggedOutShareNotice';
import { installConsoleCapture } from '@/src/features/telemetry/lib/console';
import { installErrorReporter } from '@/src/features/telemetry/lib/error-reporter';
import { TelemetryIdentitySync } from '@/src/features/telemetry/TelemetryIdentitySync';
import { ClaimLinkShareSheet } from '@/src/features/verifications/claims/link/ClaimLinkShareSheet';
import '@/src/common/util/react-native-screens-feature-flags';
import { TrueSheetProvider } from '@lodev09/react-native-true-sheet';
import { PortalHost } from '@rn-primitives/portal';
import { NavigationBar } from 'expo-navigation-bar';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  initialWindowMetrics,
  SafeAreaProvider,
} from 'react-native-safe-area-context';
import { IdentitySwitcherSheet } from '@/src/features/core/identity/IdentitySwitcherSheet';

// Otherwise expo-router hides the splash as soon as navigation mounts, before
// the providers below have anything to show; the root stack hides it once a
// screen is drawn.
void SplashScreen.preventAutoHideAsync();

installConsoleCapture();
installErrorReporter();
// iOS removes the splash without a fade by default; Android always fades.
SplashScreen.setOptions({ fade: true });

const imageViewerScreenOptions = {
  presentation: 'transparentModal' as const,
  animation: 'fade' as const,
  contentStyle: { backgroundColor: 'transparent' },
  // Let just these screens rotate to landscape; the rest of the app
  // stays portrait.
  ...(isWeb ? {} : { orientation: 'all' as const }),
};

// For screens that draw their own sheet, or nothing, over the screen below
const transparentScreenOptions = {
  presentation: 'transparentModal' as const,
  animation: 'none' as const,
  contentStyle: { backgroundColor: 'transparent' },
};

// Anchor the root stack on the tabs so that deep-linking directly
// into a modal route (e.g. `/feed/compose`, `/settings/identity`)
// mounts the tabs underneath — giving the modal something to sit on
// and a sensible target for the close button's `router.back()`.
export const unstable_settings = {
  anchor: '(tabs)',
};

function RootStack() {
  const { theme } = useTheme();
  const { currentIdentity, isLoading, isReady } = usePolycentricContext();

  // Stay permissive until the identity store has settled — pruning routes
  // during startup would break deep links that resolve after login state.
  const accountGuard = isLoading || !isReady || !!currentIdentity;

  const stack = (
    <>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <NavigationBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenLayout={
          isBrowserExtension
            ? extensionScreenLayout
            : isWeb
              ? undefined
              : renderScreenWithSplashHide
        }
        screenOptions={{
          headerShown: false,
          fullScreenGestureEnabled: !isWeb,
          // Web scrolls the document, so the scene grows with its content
          // instead of becoming a scroll port of its own.
          contentStyle: isWeb
            ? [theme.atoms.box.primary.bg, Atoms.flex_grow_1]
            : [theme.atoms.box.primary.bg, Atoms.flex_1, Atoms.overflow_auto],
          ...(isWeb
            ? { animation: 'none' as const }
            : {
                orientation: 'portrait_up' as const,
              }),
        }}
      >
        {/* Mobile requires an account for the tabs (feeds, notifications,
            ...); deep-linked profile/post views stay public everywhere. On
            web the tabs stay routable and get granular guards instead. */}
        <Stack.Protected guard={isWeb || accountGuard}>
          <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
        </Stack.Protected>

        {/* Launch route: it hands off to the tabs, so the handoff is silent. */}
        <Stack.Screen name="index" options={{ animation: 'none' }} />

        <Stack.Screen name="(onboarding)" options={{ animation: 'none' }} />

        {/* Account-only on every platform. Routes are auto-registered from
            the filesystem; the explicit declarations here exist to place
            them inside the guard. */}
        <Stack.Protected
          guard={accountGuard}
          // Without it, web falls back to the `(tabs)` anchor as the literal
          // URL `/(tabs)`, which matches `[identityId]`. Native falls back to
          // `index`, which is right: logged out, the tabs are guarded too.
          redirectTo={isWeb ? Routes.tabs.explore.index : undefined}
        >
          <Stack.Screen
            name="feed"
            options={
              isWeb
                ? {
                    presentation: 'transparentModal',
                    animation: 'fade',
                    contentStyle: { backgroundColor: 'transparent' },
                  }
                : { animation: 'slide_from_bottom' }
            }
          />
          <Stack.Screen name="settings" />
          <Stack.Screen name="moderation" />
          <Stack.Screen
            name="[identityId]/edit"
            options={transparentScreenOptions}
          />
          <Stack.Screen name="verifications/index" />
          <Stack.Screen name="events/index" />
        </Stack.Protected>

        {/* Account-only, but logged out web keeps the link and prompts to
            sign up. These routes wrap their screen in `AuthGateScreen`. */}
        <Stack.Protected guard={isWeb || accountGuard}>
          <Stack.Screen name="verifications/create" />
        </Stack.Protected>

        <Stack.Screen
          name="explore"
          options={
            isWeb
              ? { animation: 'none' }
              : {
                  animation: 'fade',
                  gestureEnabled: false,
                  fullScreenGestureEnabled: false,
                }
          }
        />

        <Stack.Screen
          name="[identityId]/identity"
          options={transparentScreenOptions}
        />
        <Stack.Screen
          name="intent/compose"
          options={transparentScreenOptions}
        />
        <Stack.Screen
          name="[identityId]/post/[keyFingerprint]/[sequence]/image/[index]"
          options={imageViewerScreenOptions}
        />
        <Stack.Screen
          name="[identityId]/verifications/[keyFingerprint]/[sequence]/image/[index]"
          options={imageViewerScreenOptions}
        />
        <Stack.Screen
          name="[identityId]/photo"
          options={imageViewerScreenOptions}
        />
        <Stack.Screen
          name="[identityId]/banner"
          options={imageViewerScreenOptions}
        />

        <Stack.Protected guard={APP_VARIANT === 'dev'}>
          <Stack.Screen
            name="storybook"
            options={isWeb ? undefined : { orientation: 'all' }}
          />
        </Stack.Protected>
      </Stack>
    </>
  );

  return stack;
}

export default function RootLayout() {
  useResyncTitleOnPopstate();
  useExtensionNavigation();

  return (
    <>
      <GestureHandlerRootView style={Atoms.flex_1}>
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <ThemeProvider>
            <LinkPreviewsProvider>
              <PolycentricProvider
                onInitialized={isWeb ? hideBootSkeleton : undefined}
              >
                <ModerationStatusPrefetch />
                <TelemetryIdentitySync />
                <TrueSheetProvider>
                  {isWeb ? (
                    <RootStack />
                  ) : (
                    <NavDrawer>
                      <RootStack />
                    </NavDrawer>
                  )}
                  <PostScreenshotHost />
                  <PortalHost />
                  <Toaster />
                  <AuthGateSheet />
                  <LoggedOutShareNotice />
                  {isWeb ? <ExtensionLoginSheet /> : null}
                  <EmojiPickerSheet />
                  <IdentitySwitcherSheet />
                  <ModerationWarningSheet />
                  <ReportSheet />
                  <EventInfoSheet />
                  <ReactionDetailsSheet />
                  <ClaimLinkShareSheet />
                  {isWeb ? null : <ActionMenuSheet />}
                  <AppUpdater />
                </TrueSheetProvider>
              </PolycentricProvider>
            </LinkPreviewsProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </>
  );
}
