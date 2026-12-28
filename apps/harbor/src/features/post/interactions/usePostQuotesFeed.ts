import { Query, QueryStatus, UpdateMode } from '@polycentric/react-native-sdk';
import {
  extractFeedToken,
  type PostData,
  postEventKey,
} from '@/src/common/lib/polycentric-hooks/helpers';
import { RefreshStrategy, useQuery } from '@/src/common/query/hooks/useQuery';
import { useOmitLabels } from '@/src/common/settings/useOmitLabels';
import {
  FEED_PAGE_SIZE,
  feedQueryKeys,
  useFeedPageInfo,
  useFeedWithOverlays,
} from '@/src/features/feed/hooks/feedCache';
import type { FeedHookResult } from '@/src/features/feed/hooks/types';
import { useChainedExtend } from '@/src/features/feed/hooks/useChainedExtend';
import { useFeedWindow } from '@/src/features/feed/hooks/useFeedWindow';

export function usePostQuotesFeed(
  post: PostData,
  enabled: boolean,
): FeedHookResult {
  const queryKey = feedQueryKeys.postQuotes(post.id);
  const omitLabels = useOmitLabels();

  const window = useFeedWindow(queryKey);

  const query = useQuery(
    queryKey,
    (status, data) =>
      new Query.GetPostQuotes({
        eventKey: postEventKey(post),
        limit: FEED_PAGE_SIZE,
        forwardToken: extractFeedToken(status, data),
        omitLabels,
        windowSize: window.size,
      }),
    { updateMode: UpdateMode.Merge },
    enabled,
  );

  const items = useFeedWithOverlays(queryKey, query.data);
  const pageInfo = useFeedPageInfo(queryKey, query.data);
  const hasNext = pageInfo?.hasNextPage ?? false;
  const requestMore = useChainedExtend(query, items.length, hasNext);

  return {
    items,
    isLoading: query.status === QueryStatus.Loading,
    isRefreshing: query.hasPendingRefresh,
    error: query.error ? new Error(query.error) : null,
    loadMore: async () => {
      window.increase();
      requestMore();
    },
    hasMore: hasNext,
    refresh: () => {
      window.reset();
      query.refresh(RefreshStrategy.Lazy);
    },
    queryKey,
  };
}
