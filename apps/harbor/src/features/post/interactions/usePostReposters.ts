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

export interface Reposter {
  identity: string;
  repostId: string;
}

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

  const { reposters, hasNext } = useMemo(
    () => decodeReposters(query.data),
    [query.data],
  );

  return {
    reposters,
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
  reposters: Reposter[];
  hasNext: boolean;
} {
  if (!data || data.byteLength === 0) return { reposters: [], hasNext: false };

  try {
    const response = v2.GetFeedResponse.fromBinary(new Uint8Array(data));
    const reposters: Reposter[] = [];

    for (const bundle of response.eventBundles) {
      const repost = decodeRepostBundle(bundle);

      if (repost) {
        reposters.push({
          identity: repost.repostedBy,
          repostId: repost.repostId,
        });
      }
    }

    return { reposters, hasNext: response.pageInfo?.hasNextPage ?? false };
  } catch {
    return { reposters: [], hasNext: false };
  }
}
