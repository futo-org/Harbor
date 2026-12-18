import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { resolveAvatarSize } from '@/src/common/components/Avatar/Avatar';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { IconButton } from '@/src/common/components/primitives/IconButton';
import { Routes } from '@/src/common/constants/routes';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { useIdentitySwitcher } from '@/src/features/core/identity/useIdentitySwitcher';
import { FollowCounts } from '@/src/features/profile/FollowCounts';
import { useProfile } from '@/src/features/profile/hooks/useProfile';
import { IdentityHandle } from '@/src/features/profile/IdentityHandle';
import { Username } from '@/src/features/profile/Username';
import { useNavDrawerStore } from './hooks/useNavDrawerStore';

export function NavDrawerHeader() {
  const { identity } = useCurrentIdentity();
  const { open: openIdentitySwitcher } = useIdentitySwitcher();

  const identityKey = identity?.identityKey;
  if (!identityKey) return null;

  const avatarSize = 'lg';

  return (
    <View style={[Atoms.px_lg, Atoms.pt_md]}>
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profile"
          onPress={() => router.navigate(Routes.tabs.profile(identityKey))}
          style={({ pressed }) => [Atoms.gap_sm, pressed && Atoms.faded]}
        >
          <ProfileAvatar identityKey={identityKey} size={avatarSize} />
          <View>
            <Username
              identity={identityKey}
              fallbackName=""
              fontSize="lg"
              fontWeight="bold"
              color="primary"
            />
            <IdentityHandle identity={identityKey} />
          </View>
        </Pressable>
        {/* We need the identity switcher chevron button to be directly to the
            right of the avatar while letting long display names also use the
            full horizontal space, ideally without nesting pressables.
            This is most easily done with a sibling with absolute positioning. */}
        <View
          pointerEvents="box-none"
          style={[
            Atoms.absolute,
            Atoms.justify_center,
            { top: 0, right: 0, height: resolveAvatarSize(avatarSize) },
          ]}
        >
          <IconButton
            icon="chevronDown"
            size="sm"
            hitSlop={Spacing.sm}
            onPress={openIdentitySwitcher}
            accessibilityLabel="Switch identity"
          />
        </View>
      </View>
      <Metrics key={identityKey} identityKey={identityKey} />
    </View>
  );
}

function Metrics({ identityKey }: { identityKey: string }) {
  const open = useNavDrawerStore((s) => s.open);
  const profile = useProfile(identityKey);
  const [fetched, setFetched] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: fetches on the first drawer open
  useEffect(() => {
    if (!open || fetched) return;

    profile.refresh();
    setFetched(true);
  }, [open]);

  return (
    <FollowCounts
      identityKey={identityKey}
      loading={!fetched || profile.isLoading}
      following={profile.followingCount}
      followers={profile.followersCount}
    />
  );
}
