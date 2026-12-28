import { FetchMode } from '@polycentric/react-native-sdk';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { type ReactNode, useCallback } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Icon from '@/src/common/components/Icon';
import { Button } from '@/src/common/components/primitives/Button';
import { IconButton } from '@/src/common/components/primitives/IconButton';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import { Routes } from '@/src/common/constants/routes';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import {
  ProfileRow,
  ProfileRowSkeletonList,
} from '@/src/features/profile/ProfileRow';
import {
  type IdentityRow,
  useIdentitySwitcherStore,
} from './useIdentitySwitcher';

const SKELETON_COUNT = 3;

const keyExtractor = (row: IdentityRow) => row.identity;

/**
 * User-facing identity switcher.
 * This component should be mounted only once.
 * `useIdentitySwitcher()` should be used to interface with it.
 */
export function IdentitySwitcherSheet() {
  const { client } = usePolycentric();
  const { identityKey: activeIdentity } = useCurrentIdentity();

  const mode = useIdentitySwitcherStore((state) => state.mode);
  const close = useIdentitySwitcherStore((state) => state.close);
  const showAdding = useIdentitySwitcherStore((state) => state.showAdding);
  const showSwitching = useIdentitySwitcherStore(
    (state) => state.showSwitching,
  );
  const switchTo = useIdentitySwitcherStore((state) => state.switchTo);
  const rows = useIdentitySwitcherStore((state) => state.rows);
  const switchingIdentity = useIdentitySwitcherStore(
    (state) => state.switchingIdentity,
  );

  const renderItem = useCallback(
    ({ item }: { item: IdentityRow }) => {
      const isActive = item.identity === activeIdentity;

      let trailing: ReactNode = null;
      if (item.identity === switchingIdentity) {
        trailing = <ActivityIndicator />;
      } else if (isActive) {
        trailing = (
          <Icon
            name="personOutline"
            size={20}
            color="accent"
            accessibilityLabel="Active identity"
          />
        );
      }

      return (
        <ProfileRow
          identity={item.identity}
          fetchMode={FetchMode.OfflineOnly}
          disabled={switchingIdentity !== null}
          trailing={trailing}
          onPress={() => {
            if (isActive) {
              close();
              router.navigate(Routes.tabs.profile(item.identity));
            } else {
              void switchTo(client, item.login);
            }
          }}
        />
      );
    },
    [activeIdentity, switchingIdentity, close, switchTo, client],
  );

  const isAdding = mode === 'adding';

  return (
    <Sheet
      open={mode !== 'closed'}
      onClose={close}
      detents={[0.35, 0.9]}
      header={
        <Sheet.Header
          title={isAdding ? 'Add identity' : 'Identities'}
          closeIcon={isAdding ? 'chevronBack' : undefined}
          onClose={isAdding ? showSwitching : close}
          disabled={switchingIdentity !== null}
          right={
            isAdding ? undefined : (
              <IconButton
                icon={(props) => <Icon name="personAddOutline" {...props} />}
                accessibilityLabel="Add identity"
                variant="ghost"
                size="md"
                hitSlop={Spacing.sm}
                disabled={switchingIdentity !== null}
                // IconButton doesn't dim itself when disabled.
                style={switchingIdentity !== null && Atoms.faded}
                onPress={showAdding}
              />
            )
          }
        />
      }
    >
      <Sheet.Content style={{ padding: 0 }}>
        <View
          // Maintain a reasonable size on all platforms.
          style={isWeb ? { height: 'clamp(360px, 60vh, 560px)' } : Atoms.flex_1}
        >
          {isAdding ? (
            <AddIdentityForm onAction={close} />
          ) : (
            <FlashList
              data={rows ?? []}
              renderItem={renderItem}
              keyExtractor={keyExtractor}
              extraData={switchingIdentity}
              ListFooterComponent={
                rows === null ? (
                  <ProfileRowSkeletonList count={SKELETON_COUNT} />
                ) : null
              }
            />
          )}
        </View>
      </Sheet.Content>
    </Sheet>
  );
}

/** Sheet content for adding a new identity. */
function AddIdentityForm({ onAction }: { onAction: () => void }) {
  return (
    <View style={[Atoms.gap_md, Atoms.p_lg]}>
      <Button
        title="Create new identity"
        variant="primary"
        fullWidth
        href={Routes.onboarding.signup.index}
        onPress={onAction}
      />
      <Button
        title="Use existing identity"
        variant="tertiary"
        fullWidth
        href={Routes.onboarding.login}
        onPress={onAction}
      />
    </View>
  );
}
