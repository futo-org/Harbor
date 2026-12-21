import {
  Query,
  QueryStatus,
  UpdateMode,
  v2,
} from '@polycentric/react-native-sdk';
import { useMemo } from 'react';
import {
  decodeRepostBundle,
  extractFeedToken,
  type PostData,
  postEventKey,
  shouldExtend,
} from '@/src/common/lib/polycentric-hooks/helpers';
import { RefreshStrategy, useQuery } from '@/src/common/query/hooks/useQuery';
import { feedQueryKeys } from '@/src/features/feed/hooks/feedCache';

export function usePostReposters(post: PostData, enabled: boolean) {
  const query = useQuery(
    feedQueryKeys.postReposts(post.id),
    (status, data) =>
      new Query.GetPostReposts({
        eventKey: postEventKey(post),
        forwardToken: extractFeedToken(status, data),
      }),
    { updateMode: UpdateMode.Merge },
    enabled,
  );

  const { reposterIdentities, hasNext } = useMemo(
    () => decodeReposters(query.data),
    [query.data],
  );

  return {
    reposterIdentities,
    isLoading: query.status === QueryStatus.Loading,
    isRefreshing: query.hasPendingRefresh,
    hasMore: hasNext,
    loadMore: () => {
      if (shouldExtend(hasNext, query)) query.extend();
    },
    refresh: () => query.refresh(RefreshStrategy.Lazy),
  };
}

function decodeReposters(data: ArrayBuffer | undefined): {
  reposterIdentities: string[];
  hasNext: boolean;
} {
  if (!data?.byteLength) return { reposterIdentities: [], hasNext: false };

  try {
    const response = v2.GetFeedResponse.fromBinary(new Uint8Array(data));
    const reposterIdentities = new Set<string>();

    for (const bundle of response.eventBundles) {
      const repost = decodeRepostBundle(bundle);

      if (repost) reposterIdentities.add(repost.repostedBy);
    }

    return {
      reposterIdentities: [...reposterIdentities],
      hasNext: response.pageInfo?.hasNextPage ?? false,
    };
  } catch {
    return { reposterIdentities: [], hasNext: false };
  }
}
