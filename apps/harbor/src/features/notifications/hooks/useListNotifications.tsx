import {
  labelsFromNotificationsResponse,
  Query,
  v2,
} from '@polycentric/react-native-sdk';
import { useMemo } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { labelMapFromSets } from '@/src/common/lib/polycentric-hooks/helpers';
import { RefreshStrategy, useQuery } from '@/src/common/query/hooks/useQuery';
import { useOmitLabels } from '@/src/common/settings/useOmitLabels';
import { useFeedEntryWithOverlays } from '@/src/features/feed/hooks/feedCache';
import { decodeNotifications, type NotificationData } from '../utils';

export type UseListNotificationsResult = {
  items: NotificationData[];
  isLoading: boolean;
  /** True only for a user-initiated refresh — drives the RefreshControl. */
  isRefreshing: boolean;
  error: string | null;
  refresh: () => void;
};

export default function useListNotifications(
  enabled = true,
): UseListNotificationsResult {
  const { actor } = usePolycentric();
  const identity = actor?.identity ?? '';
  const omitLabels = useOmitLabels();
  const queryKey = ['list_notifications', identity];

  const query = useQuery(
    queryKey,
    new Query.ListNotifications({ identity, omitLabels }),
    undefined,
    enabled && !!identity,
  );

  const notifications = useMemo(() => {
    if (!query.data) return [];

    const response = v2.ListNotificationsResponse.fromBinary(
      new Uint8Array(query.data),
    );
    const labels = labelMapFromSets(
      labelsFromNotificationsResponse(query.data),
    );

    return decodeNotifications(response, labels);
  }, [query.data]);

  const feed = useFeedEntryWithOverlays(queryKey, query.data, () => [
    notifications.flatMap((item) => {
      if (item.kind === 'reply') return item.reply;

      if (item.kind === 'quote') return item.quote;

      if (item.kind === 'mention') return item.mentioningPost;

      return [];
    }),
    undefined,
  ]);
  const items = useMemo(
    () =>
      notifications.map((item) => {
        const post = feed?.posts.get(item.id)?.post;
        if (!post) return item;

        if (item.kind === 'reply') return { ...item, reply: post };

        if (item.kind === 'quote') return { ...item, quote: post };

        if (item.kind === 'mention') return { ...item, mentioningPost: post };

        return item;
      }),
    [notifications, feed],
  );

  return {
    items,
    isLoading: query.isLoading,
    isRefreshing: query.hasPendingRefresh,
    error: query.error,
    refresh: () => query.refresh(RefreshStrategy.Lazy),
  };
}
