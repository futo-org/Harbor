import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Screen } from '@/src/common/components/layout/Layout';
import { ScreenHeader } from '@/src/common/components/layout/ScreenHeader';
import { Text } from '@/src/common/components/primitives/Text';
import { Routes } from '@/src/common/constants/routes';
import { usePageTitle } from '@/src/common/lib/navigation/usePageTitle';
import { useCurrentAuthorization } from '@/src/common/lib/polycentric-hooks/useCurrentAuthorization';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { AddServerForm } from './AddServerForm';
import { ServerRemovalSheet } from './ServerRemovalSheet';
import { ServerRow } from './ServerRow';
import { useServerSettings } from './useServerSettings';

export default function ServersSettingsScreen() {
  usePageTitle('Servers');
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const {
    servers,
    suggestedServers,
    isBusy,
    addError,
    addServer,
    removal,
    requestRemoval,
    confirmRemoval,
    removeAnyway,
    cancelRemoval,
  } = useServerSettings();
  const { canRotate } = useCurrentAuthorization();

  const back = () =>
    router.canGoBack()
      ? router.back()
      : router.navigate(Routes.tabs.settings.index);

  return (
    <Screen>
      <Screen.PrimaryColumn>
        <View style={[Atoms.px_lg, Atoms.flex_1, theme.atoms.box.primary.bg]}>
          <ScreenHeader title="Servers" onBack={back} />
          <ScrollView
            style={Atoms.flex_1}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              Atoms.gap_lg,
              { paddingBottom: insets.bottom + Spacing['4xl'] },
            ]}
          >
            {servers.length === 0 ? (
              <Text color="muted">No servers configured</Text>
            ) : (
              <View style={Atoms.gap_sm}>
                {servers.map((server) => (
                  <ServerRow
                    key={server}
                    server={server}
                    status="active"
                    onAction={
                      canRotate ? () => requestRemoval(server) : undefined
                    }
                  />
                ))}
              </View>
            )}

            {suggestedServers.length > 0 && (
              <View style={Atoms.gap_sm}>
                <Text color="muted">Suggested servers</Text>
                {suggestedServers.map((server) => (
                  <ServerRow
                    key={server}
                    server={server}
                    status="suggested"
                    onAction={canRotate ? () => addServer(server) : undefined}
                  />
                ))}
              </View>
            )}

            {canRotate ? (
              <AddServerForm
                isBusy={isBusy}
                error={addError}
                onSubmit={addServer}
              />
            ) : null}
          </ScrollView>

          <ServerRemovalSheet
            removal={removal}
            isBusy={isBusy}
            onConfirm={confirmRemoval}
            onRemoveAnyway={removeAnyway}
            onClose={cancelRemoval}
          />
        </View>
      </Screen.PrimaryColumn>
    </Screen>
  );
}
