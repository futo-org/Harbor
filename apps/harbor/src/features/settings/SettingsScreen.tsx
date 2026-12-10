import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Switch, View } from 'react-native';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { ListItemGroup } from '@/src/common/components/composites/ListItemGroup';
import Icon from '@/src/common/components/Icon';
import { AppFooter } from '@/src/common/components/layout/AppFooter';
import { Screen } from '@/src/common/components/layout/Layout';
import Topbar from '@/src/common/components/layout/Topbar';
import { ListItem } from '@/src/common/components/primitives/ListItem';
import { Text } from '@/src/common/components/primitives/Text';
import { ScrollView } from '@/src/common/components/ScrollView';
import { SegmentedButton } from '@/src/common/components/SegmentedButton';
import {
  CONTENT_POLICY_URL,
  SUPPORT_EMAIL,
} from '@/src/common/constants/constants';
import { TAB_BAR_HEIGHT } from '@/src/common/constants/layout';
import { Routes } from '@/src/common/constants/routes';
import { usePageTitle } from '@/src/common/lib/navigation/usePageTitle';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useCurrentAuthorization } from '@/src/common/lib/polycentric-hooks/useCurrentAuthorization';
import { useLinkPreviews } from '@/src/common/link-previews/provider';
import { useTheme } from '@/src/common/theme/provider';
import { THEME_PREFERENCE_OPTIONS } from '@/src/common/theme/themePreferenceOptions';
import { Atoms } from '@/src/common/theme/tokens';
import { APP_VARIANT } from '@/src/common/util/application';
import { isWeb } from '@/src/common/util/platform';
import {
  canSelfUpdate,
  checkForUpdate,
} from '@/src/features/core/apk-update/checkForUpdate';
import useModerationStatus from '@/src/features/moderation/hooks/useModerationStatus';
import { serverHost } from '@/src/features/moderation/serverHost';
import { IdentityHandle } from '@/src/features/profile/IdentityHandle';
import { Username } from '@/src/features/profile/Username';
import { ErrorReportsSettingRow } from '@/src/features/telemetry/TelemetrySettingRows';
import { useIdentitySwitcher } from '../core/identity/useIdentitySwitcher';
import { SyncIssuesChip, useSyncIssues } from './sync-events/SyncIssues';
import { useLastSyncedLabel } from './sync-events/useLastSyncedLabel';

function AppearanceSettingRow() {
  const { theme, themePreference, setThemePreference } = useTheme();

  return (
    <ListItem pressable={false}>
      <View
        style={[
          Atoms.flex_row,
          Atoms.align_center,
          Atoms.justify_between,
          Atoms.pl_xs,
        ]}
      >
        <View style={[Atoms.flex_row, Atoms.align_center, Atoms.gap_md]}>
          <Icon
            name={theme.scheme === 'dark' ? 'themeDark' : 'themeLight'}
            size={22}
            // Gray in dark mode, unlike the other settings icons
            color={theme.scheme === 'dark' ? 'secondary' : 'accent'}
          />
          <Text variant="body">Theme</Text>
        </View>
        <SegmentedButton
          segments={THEME_PREFERENCE_OPTIONS.map(
            ({ preference, label, icon }) => ({
              label,
              icon,
              active: themePreference === preference,
              onPress: () => setThemePreference(preference),
            }),
          )}
        />
      </View>
    </ListItem>
  );
}

function LinkPreviewSettingRow() {
  const { enabled, setEnabled } = useLinkPreviews();

  return (
    <ListItem onPress={() => setEnabled(!enabled)}>
      <View
        style={[
          Atoms.flex_row,
          Atoms.align_center,
          Atoms.justify_between,
          Atoms.pl_xs,
        ]}
      >
        <View style={[Atoms.flex_row, Atoms.align_center, Atoms.gap_md]}>
          <Icon name="image" size={22} color="accent" />
          <Text variant="body">Generate Link Previews</Text>
        </View>
        <Switch value={enabled} onValueChange={setEnabled} />
      </View>
    </ListItem>
  );
}

export default function SettingsTabScreen() {
  usePageTitle('Settings');

  const { identityKey } = useCurrentIdentity();
  const { canRotate } = useCurrentAuthorization();
  const { moderatedServers } = useModerationStatus();

  const { open: openIdentitySwitcher } = useIdentitySwitcher();

  return (
    <Screen>
      <Screen.PrimaryColumn>
        <View style={[Atoms.flex_1]}>
          <ScrollView
            HeaderComponent={<Topbar title="Settings" />}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[{ paddingBottom: TAB_BAR_HEIGHT + 16 }]}
          >
            <View style={[Atoms.p_lg, Atoms.gap_xl]}>
              <ListItemGroup>
                <ListItemWrapper
                  onPress={() => router.navigate(Routes.tabs.settings.identity)}
                >
                  {identityKey && (
                    <CurrentIdentityBadge identityKey={identityKey} />
                  )}
                </ListItemWrapper>
              </ListItemGroup>

              <ListItemGroup label="Appearance">
                <AppearanceSettingRow />
              </ListItemGroup>

              <ListItemGroup label="Posting">
                <LinkPreviewSettingRow />
              </ListItemGroup>

              <ListItemGroup label="Identity">
                <ListItemWrapper
                  onPress={
                    canRotate
                      ? () => router.navigate(Routes.tabs.settings.pairIdentity)
                      : undefined
                  }
                >
                  <Text variant="body">Pair Identity</Text>
                </ListItemWrapper>
                <ListItemWrapper
                  onPress={
                    canRotate
                      ? () => router.navigate(Routes.tabs.settings.createBackup)
                      : undefined
                  }
                >
                  <Text variant="body">Back Up Identity</Text>
                </ListItemWrapper>
                <ListItemWrapper
                  onPress={() =>
                    router.navigate(Routes.tabs.settings.checkBackup)
                  }
                >
                  <Text variant="body">Test Backup</Text>
                </ListItemWrapper>
                <ListItemWrapper onPress={openIdentitySwitcher}>
                  <Text variant="body">Switch Identity</Text>
                </ListItemWrapper>
                {identityKey && (
                  <ListItemWrapper
                    onPress={() =>
                      router.navigate(Routes.tabs.settings.deleteIdentity)
                    }
                  >
                    <Text variant="body" color="danger">
                      Delete Identity
                    </Text>
                  </ListItemWrapper>
                )}
              </ListItemGroup>

              <ListItemGroup label="Servers">
                <ListItemWrapper
                  onPress={() => router.navigate(Routes.tabs.settings.servers)}
                >
                  <Text variant="body">
                    {canRotate ? 'Configure servers' : 'View servers'}
                  </Text>
                </ListItemWrapper>
                <SyncEventsSettingRow identityKey={identityKey} />
              </ListItemGroup>

              {moderatedServers.length > 0 ? (
                <ListItemGroup label="Moderation">
                  <ListItemWrapper
                    onPress={() =>
                      router.navigate(Routes.tabs.moderation.reports)
                    }
                  >
                    <Text variant="body">Reports</Text>
                  </ListItemWrapper>
                  {moderatedServers.map((server) => (
                    <ListItemWrapper
                      key={server}
                      onPress={() =>
                        router.navigate(
                          `${Routes.tabs.moderation.banList}?server=${encodeURIComponent(server)}`,
                        )
                      }
                    >
                      <Text variant="body">
                        {moderatedServers.length > 1
                          ? `Ban list · ${serverHost(server)}`
                          : 'Ban list'}
                      </Text>
                    </ListItemWrapper>
                  ))}
                </ListItemGroup>
              ) : null}

              <ListItemGroup label="Content Moderation">
                <ListItemWrapper
                  onPress={() =>
                    router.navigate(Routes.tabs.settings.moderationSettings)
                  }
                >
                  <Text variant="body">Moderation preferences</Text>
                </ListItemWrapper>
                <ListItemWrapper
                  onPress={() =>
                    router.navigate(Routes.tabs.settings.blockedUsers)
                  }
                >
                  <Text variant="body">Blocked users</Text>
                </ListItemWrapper>
              </ListItemGroup>

              <ListItemGroup label="Troubleshooting">
                <ListItemWrapper
                  onPress={() => router.navigate(Routes.tabs.settings.feedback)}
                >
                  <Text variant="body">Send feedback</Text>
                </ListItemWrapper>
                <ListItemWrapper
                  onPress={() => router.navigate(Routes.tabs.settings.logs)}
                >
                  <Text variant="body">View logs</Text>
                </ListItemWrapper>
                <ErrorReportsSettingRow />
              </ListItemGroup>

              <ListItemGroup label="Developer">
                <ListItemWrapper
                  onPress={() =>
                    router.navigate(Routes.tabs.settings.featureFlags)
                  }
                >
                  <Text variant="body">Feature flags</Text>
                </ListItemWrapper>
                {APP_VARIANT === 'dev' ? (
                  <ListItemWrapper
                    onPress={() => router.navigate(Routes.storybook)}
                  >
                    <Text variant="body">Storybook</Text>
                  </ListItemWrapper>
                ) : null}
              </ListItemGroup>

              <ListItemGroup label="About">
                <VersionRow />
                {canSelfUpdate() ? <CheckForUpdatesRow /> : null}
                <ListItemWrapper
                  onPress={() =>
                    void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(
                      () => {},
                    )
                  }
                >
                  <View style={[Atoms.flex_1, Atoms.gap_2xs]}>
                    <Text variant="body">Contact support</Text>
                    <Text variant="small" color="muted" selectable>
                      {SUPPORT_EMAIL}
                    </Text>
                  </View>
                </ListItemWrapper>
                <ListItemWrapper
                  onPress={() =>
                    void Linking.openURL(CONTENT_POLICY_URL).catch(() => {})
                  }
                >
                  <Text variant="body">Content policy</Text>
                </ListItemWrapper>
                <ListItemWrapper
                  onPress={() =>
                    router.navigate(Routes.tabs.settings.legalNotices)
                  }
                >
                  <Text variant="body">Legal notices</Text>
                </ListItemWrapper>
              </ListItemGroup>

              <AppFooter showThemeSwitcher={false} style={Atoms.pt_xl} />
            </View>
          </ScrollView>
        </View>
      </Screen.PrimaryColumn>
    </Screen>
  );
}

function CurrentIdentityBadge({ identityKey }: { identityKey: string }) {
  return (
    <View
      style={[Atoms.flex_row, Atoms.items_center, Atoms.gap_md, { flex: 1 }]}
    >
      <ProfileAvatar identityKey={identityKey} size="md" />
      <View
        style={[
          Atoms.flex_row,
          Atoms.gap_sm,
          { flex: 1, alignItems: 'baseline' },
        ]}
      >
        <Username
          identity={identityKey}
          variant="subtitle"
          fontWeight="semibold"
        />
        <IdentityHandle identity={identityKey} />
      </View>
    </View>
  );
}

function SyncEventsSettingRow({ identityKey }: { identityKey: string | null }) {
  const issues = useSyncIssues(identityKey);
  const lastSynced = useLastSyncedLabel(identityKey);

  return (
    <ListItemWrapper
      onPress={() => router.navigate(Routes.tabs.settings.syncEvents)}
    >
      <View style={[Atoms.flex_1, Atoms.gap_2xs]}>
        <Text variant="body">Sync events</Text>
        <Text variant="small" color="muted">
          {lastSynced}
        </Text>
      </View>
      <View style={Atoms.pr_sm}>
        <SyncIssuesChip issues={issues} />
      </View>
    </ListItemWrapper>
  );
}

function ListItemWrapper({
  children,
  onPress,
}: {
  children: React.ReactNode;
  onPress?: () => void;
}) {
  return (
    <ListItem pressable={!!onPress} onPress={onPress}>
      <View
        style={[
          Atoms.flex_row,
          Atoms.items_center,
          Atoms.justify_between,
          Atoms.pl_xs,
          !onPress && Atoms.faded,
        ]}
      >
        {children}
        <Icon name="chevronForward" size={18} color="muted" />
      </View>
    </ListItem>
  );
}

function VersionRow() {
  const version = isWeb
    ? Constants.expoConfig?.version
    : Application.nativeApplicationVersion;
  const build = isWeb ? null : Application.nativeBuildVersion;

  return (
    <ListItem pressable={false}>
      <View
        style={[
          Atoms.flex_row,
          Atoms.items_center,
          Atoms.justify_between,
          Atoms.pl_xs,
        ]}
      >
        <Text variant="body">Version</Text>
        <Text variant="body" color="muted">
          {version ?? 'unknown'}
          {build ? ` (${build})` : ''}
        </Text>
      </View>
    </ListItem>
  );
}

function CheckForUpdatesRow() {
  const [checking, setChecking] = useState(false);

  const onPress = async () => {
    if (checking) return;
    setChecking(true);
    try {
      await checkForUpdate({ manual: true });
    } finally {
      setChecking(false);
    }
  };

  return (
    <ListItem onPress={() => void onPress()}>
      <View
        style={[
          Atoms.flex_row,
          Atoms.items_center,
          Atoms.justify_between,
          Atoms.pl_xs,
        ]}
      >
        <View style={[Atoms.flex_row, Atoms.align_center, Atoms.gap_md]}>
          <Icon name="download" size={22} color="accent" />
          <Text variant="body">Check for updates</Text>
        </View>
        {checking ? <ActivityIndicator size="small" /> : null}
      </View>
    </ListItem>
  );
}
