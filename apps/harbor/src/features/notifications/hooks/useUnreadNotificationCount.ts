import { Query, v2 } from '@polycentric/react-native-sdk';
import { useCallback, useMemo } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { setQueryCache, useQuery } from '@/src/common/query/hooks/useQuery';

/** Servers stop counting here. */
const MAX_COUNT = 100;

function queryKey(identity: string) {
  return ['unread_notification_count', identity];
}

function encodeCount(count: number): ArrayBuffer {
  return v2.SubscribeUnreadNotificationCountResponse.toBinary({ count })
    .buffer as ArrayBuffer;
}

/** Badge text for `count` unread notifications, or null when none. */
export function unreadNotificationsBadgeLabel(count: number): string | null {
  if (count <= 0) return null;
  return count >= MAX_COUNT ? '99+' : String(count);
}

/**
 * Unread notification count for the active identity, pushed by the servers
 * over an open `NotificationService.SubscribeUnreadNotificationCount`
 * stream while `enabled`.
 */
export default function useUnreadNotificationCount(enabled = true): number {
  const client = usePolycentric();
  const identity = client.activeIdentityKey ?? '';

  const query = useQuery(
    queryKey(identity),
    new Query.SubscribeUnreadNotificationCount({}),
    undefined,
    enabled && !!identity,
  );

  return useMemo(() => {
    if (!query.data) return 0;
    return v2.SubscribeUnreadNotificationCountResponse.fromBinary(
      new Uint8Array(query.data),
    ).count;
  }, [query.data]);
}

/**
 * Marks the active identity's notifications up to `lastSeen` as read on
 * every server (`NotificationService.AcknowledgeNotifications`), zeroing
 * the badge first.
 */
export function useAcknowledgeNotifications(): (
  lastSeen: v2.EventKey,
) => Promise<void> {
  const client = usePolycentric();
  const identity = client.activeIdentityKey ?? '';

  return useCallback(
    async (lastSeen: v2.EventKey) => {
      if (!identity) return;
      const key = queryKey(identity);
      setQueryCache(key, { data: encodeCount(0) });
      await client.acknowledgeNotifications(lastSeen);
      client.core.invalidateQuery(key);
    },
    [client, identity],
  );
}
