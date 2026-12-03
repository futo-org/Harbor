import { Routes } from '@/src/common/constants/routes';
import { useFeatureFlag } from '@/src/common/feature-flags/hooks/useFeatureFlag';
import { usePolycentricContext } from '@/src/common/lib/polycentric-hooks/context';
import { useTheme } from '@/src/common/theme/provider';
import useUnreadNotificationCount, {
  unreadNotificationsBadgeLabel,
} from '@/src/features/notifications/hooks/useUnreadNotificationCount';
import { isWeb } from '@/src/common/util/platform';
import { Stack } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';

export default function TabsLayout() {
  const { theme } = useTheme();
  const { currentIdentity, isLoading, isReady } = usePolycentricContext();
  const anywhereEnabled = useFeatureFlag('anywhere');
  // The web sidebar subscribes itself.
  const unreadNotificationsLabel = unreadNotificationsBadgeLabel(
    useUnreadNotificationCount(!isWeb),
  );

  // Stay permissive until the identity store has settled — pruning routes
  // during startup would break deep links that resolve after login state.
  const accountGuard = isLoading || !isReady || !!currentIdentity;

  if (isWeb) {
    // Web has no visible tab bar (the sidebar in Layout.tsx is the nav);
    // a navigator is used instead of a plain <Slot/> so the account-only
    // routes can be route-guarded. Guarded routes redirect to explore while
    // logged out; explore/search stay public.
    return (
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'none',
        }}
      >
        <Stack.Protected
          guard={accountGuard}
          // Without it, expo-router falls back to the unguarded route with the
          // shortest name: the empty `search` placeholder
          redirectTo={Routes.tabs.explore.index}
        >
          <Stack.Screen name="feed" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="verifications" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="claims" />
        </Stack.Protected>
        <Stack.Screen name="explore" />
        {/* The flag only takes it out of the sidebar: its address still opens. */}
        <Stack.Screen name="anywhere" />
        <Stack.Screen name="search" />
      </Stack>
    );
  }

  return (
    <NativeTabs
      backBehavior="history"
      minimizeBehavior="never"
      backgroundColor={theme.colors.box.primary.bg}
      iconColor={theme.colors.primary}
      tintColor={theme.colors.primary}
      indicatorColor={theme.colors.box.secondary.bg}
      rippleColor={theme.colors.box.secondary.bg_hover}
      badgeBackgroundColor={theme.colors.box.accent.bg}
      badgeTextColor={theme.colors.light}
    >
      <NativeTabs.Trigger name="feed">
        <NativeTabs.Trigger.Label>Feed</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house" md="home" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="explore">
        <NativeTabs.Trigger.Label>Explore</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="anywhere" hidden={!anywhereEnabled}>
        <NativeTabs.Trigger.Label>Anywhere</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="globe" md="language" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="notifications">
        <NativeTabs.Trigger.Label>Notifications</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bell" md="notifications" />
        {unreadNotificationsLabel && (
          <NativeTabs.Trigger.Badge>
            {unreadNotificationsLabel}
          </NativeTabs.Trigger.Badge>
        )}
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="verifications">
        <NativeTabs.Trigger.Label>Verifications</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="checkmark.seal" md="verified" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
