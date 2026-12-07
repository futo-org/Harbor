import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import type { AvatarSizePreset } from '@/src/common/components/Avatar/Avatar';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { Text } from '@/src/common/components/primitives/Text';
import { TimeAgo } from '@/src/common/components/TimeAgo';
import { Routes } from '@/src/common/constants/routes';
import { useWebHover } from '@/src/common/lib/useWebHover';
import { Atoms } from '@/src/common/theme/tokens';
import { IdentityHandle } from '@/src/features/profile/IdentityHandle';
import { Username } from '@/src/features/profile/Username';

/** The post-style author line: inline avatar, name, id, and time. */
export function ClaimAuthorLine({
  identity,
  createdAt,
  avatarSize = 'sm',
}: {
  identity: string;
  createdAt: bigint;
  avatarSize?: AvatarSizePreset;
}) {
  const { hovered, onHoverIn, onHoverOut } = useWebHover();

  return (
    <View style={[Atoms.flex_row, Atoms.align_center, Atoms.gap_sm]}>
      <Pressable
        onPress={() => router.navigate(Routes.tabs.profile(identity))}
        onHoverIn={onHoverIn}
        onHoverOut={onHoverOut}
        style={[
          Atoms.flex_row,
          Atoms.align_center,
          avatarSize === 'sm' ? Atoms.gap_sm : Atoms.gap_md,
          Atoms.flex_shrink_1,
        ]}
      >
        <ProfileAvatar identityKey={identity} size={avatarSize} />
        <Username
          identity={identity}
          fontWeight="bold"
          style={hovered && Atoms.text_underline}
        />
        <IdentityHandle identity={identity} />
      </Pressable>
      <Text color="muted" fontWeight="bold">
        ·
      </Text>
      <Text color="muted" style={Atoms.flex_shrink_0}>
        <TimeAgo since={createdAt} />
      </Text>
    </View>
  );
}
