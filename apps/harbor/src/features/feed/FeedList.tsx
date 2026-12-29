import type { ListRenderItem } from '@shopify/flash-list';
import { forwardRef, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ListEmpty } from '@/src/common/components/ListEmpty';
import { PullRefreshControl } from '@/src/common/components/PullRefreshControl';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { ThemeOverride, useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import { List } from '../../common/components/List/List';
import type { ListProps, ListRef } from '../../common/components/List/types';
import { Post } from '../post/Post';
import { PostSkeletonList } from '../post/PostSkeleton';
import { FeedError } from './FeedError';
import type { FeedHookResult } from './hooks/types';

export type FeedListProps = Omit<ListProps<PostData>, 'data' | 'renderItem'> & {
  feed: FeedHookResult;
  emptyMessage?: string;
  renderItem?: ListProps<PostData>['renderItem'];
};

const defaultKeyExtractor = (item: PostData) => item.repostId ?? item.id;

/** A post in a feed, on alternating backgrounds starting with a colored one. */
function FeedRow({ post, index }: { post: PostData; index: number }) {
  const { theme } = useTheme();
  const striped = index % 2 === 0;

  return (
    <View
      style={[
        Atoms.rounded_lg,
        striped ? theme.atoms.feed_stripe : theme.atoms.transparent.bg,
      ]}
    >
      {/* The stripe is light in both themes, so dark theme text would be
          unreadable on it. */}
      <ThemeOverride scheme={striped ? 'light' : theme.scheme}>
        <Post post={post} hideBottomBorder rounded compactLinkPreview />
      </ThemeOverride>
    </View>
  );
}

const defaultRenderItem: ListRenderItem<PostData> = ({ item, index }) => (
  <FeedRow post={item} index={index} />
);

/** Row shapes differ enough in height that sharing a recycle pool forces a
 *  re-measure on every reuse. */
const defaultGetItemType = (item: PostData) => {
  if (item.images?.length) return 'images';
  if (item.quoteId) return 'quote';
  if (item.links?.length) return 'link';
  return 'text';
};

/** First paint mounts only a viewport's worth of rows; the rest follow
 *  once the initial render has settled. */
const INITIAL_RENDER_COUNT = 8;

const FeedList = forwardRef<ListRef, FeedListProps>(function FeedList(
  {
    feed,
    emptyMessage = 'No posts yet',
    renderItem = defaultRenderItem,
    keyExtractor = defaultKeyExtractor,
    getItemType = defaultGetItemType,
    initialHeaderHeight = 0,
    ...rest
  },
  ref,
) {
  const { theme } = useTheme();

  const [expanded, setExpanded] = useState(isWeb);
  const hasItems = feed.items.length > 0;
  useEffect(() => {
    if (expanded || !hasItems) return;
    const handle = requestIdleCallback(() => setExpanded(true));
    return () => cancelIdleCallback(handle);
  }, [expanded, hasItems]);

  const items = useMemo(
    () =>
      expanded || feed.items.length <= INITIAL_RENDER_COUNT
        ? feed.items
        : feed.items.slice(0, INITIAL_RENDER_COUNT),
    [expanded, feed.items],
  );

  const insets = useSafeAreaInsets();

  const emptyComponent = useMemo(
    () =>
      feed.error ? (
        <FeedError onRetry={feed.refresh} />
      ) : feed.isLoading ? (
        <PostSkeletonList />
      ) : (
        <ListEmpty>{emptyMessage}</ListEmpty>
      ),
    [feed.error, feed.isLoading, feed.refresh, emptyMessage],
  );

  const showLoadingMore = feed.hasMore && feed.items.length > 0;
  const footerComponent = useMemo(
    () => (
      <View style={[!isWeb && { paddingBottom: insets.bottom }]}>
        {showLoadingMore ? (
          <View style={[Atoms.items_center, Atoms.p_lg]}>
            <ActivityIndicator
              size="small"
              color={theme.colors.muted}
              accessibilityLabel="Loading more posts"
            />
          </View>
        ) : null}
      </View>
    ),
    [showLoadingMore, insets.bottom, theme.colors.muted],
  );

  return (
    <List<PostData>
      ref={ref}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      getItemType={getItemType}
      data={items}
      // FlashList doesn't re-render a row when only its index changes, which
      // would leave the stripes out of step after a post is added or removed.
      extraData={items}
      initialHeaderHeight={initialHeaderHeight}
      restorationKey={feed.queryKey?.join('\0')}
      ListEmptyComponent={emptyComponent}
      ListFooterComponent={footerComponent}
      onEndReached={feed.hasMore ? feed.loadMore : undefined}
      // Start fetching the next page two viewports before the end so
      // infinite scroll stays ahead of the reader.
      onEndReachedThreshold={2}
      drawDistance={500}
      refreshControl={
        !isWeb ? (
          <PullRefreshControl
            refreshing={feed.isRefreshing}
            onRefresh={feed.refresh}
          />
        ) : undefined
      }
      showsVerticalScrollIndicator={false}
      {...rest}
    />
  );
});

export default FeedList;
