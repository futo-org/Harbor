import { ActivityIndicator, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { List } from '@/src/common/components/List/List';
import { ListEmpty } from '@/src/common/components/ListEmpty';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import { FollowableProfileRow } from '@/src/features/profile/FollowableProfileRow';
import { type Reposter, usePostReposters } from './usePostReposters';

export function PostRepostersList({
  post,
  active,
}: {
  post: PostData;
  active: boolean;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const list = usePostReposters(post, active);

  return (
    <List<Reposter>
      data={list.reposters}
      keyExtractor={(reposter) => reposter.repostId}
      renderItem={({ item }) => (
        <FollowableProfileRow identity={item.identity} />
      )}
      ListEmptyComponent={
        list.isLoading || !active ? null : <ListEmpty>No reposts yet</ListEmpty>
      }
      ListFooterComponent={
        list.hasMore && list.reposters.length > 0 ? (
          <View style={[Atoms.items_center, Atoms.p_lg]}>
            <ActivityIndicator
              size="small"
              color={theme.colors.muted}
              accessibilityLabel="Loading more"
            />
          </View>
        ) : null
      }
      onEndReached={list.hasMore ? list.loadMore : undefined}
      onEndReachedThreshold={0.5}
      contentContainerStyle={{ paddingBottom: insets.bottom + Spacing.lg }}
      refreshControl={
        isWeb ? undefined : (
          <RefreshControl
            refreshing={list.isRefreshing}
            onRefresh={list.refresh}
          />
        )
      }
      showsVerticalScrollIndicator={false}
    />
  );
}
