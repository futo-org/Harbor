import { type Href, router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Text } from '@/src/common/components/primitives/Text';
import { Routes } from '@/src/common/constants/routes';
import { Atoms } from '@/src/common/theme/tokens';

type FollowCountsProps = {
  identityKey: string;
  following: number;
  followers: number;
  /** Shows an ellipsis in place of the counts. */
  loading?: boolean;
};

/** Following / followers counts linking to their lists. */
export function FollowCounts({
  identityKey,
  following,
  followers,
  loading,
}: FollowCountsProps) {
  const counts: {
    label: string;
    count: number;
    route: Href;
  }[] = [
    {
      label: 'Following',
      count: following,
      route: Routes.tabs.profileFollowing(identityKey),
    },
    {
      label: 'Followers',
      count: followers,
      route: Routes.tabs.profileFollowers(identityKey),
    },
  ];

  return (
    <View style={[Atoms.flex_row, Atoms.gap_md, Atoms.mt_sm]}>
      {counts.map(({ label, count, route }) => (
        <Pressable
          key={label}
          accessibilityRole="link"
          onPress={() => router.navigate(route)}
          style={({ pressed }) => [pressed && Atoms.faded]}
        >
          <Text color="muted" selectable={false}>
            <Text fontWeight="semibold">{loading ? '…' : count}</Text> {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
