import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { Routes } from '@/src/common/constants/routes';
import { Atoms } from '@/src/common/theme/tokens';
import { Username } from '@/src/features/profile/Username';

export function ReporterChip({ identity }: { identity: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.navigate(Routes.tabs.profile(identity))}
      style={[Atoms.flex_row, Atoms.items_center, Atoms.gap_2xs]}
    >
      <ProfileAvatar identityKey={identity} size="xs" />
      <Username
        identity={identity}
        variant="small"
        color="secondary"
        fontWeight="semibold"
        selectable={false}
      />
    </Pressable>
  );
}
