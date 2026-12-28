import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { List } from '@/src/common/components/List/List';
import type { ListRef } from '@/src/common/components/List/types';
import { Screen } from '@/src/common/components/layout/Layout';
import Topbar from '@/src/common/components/layout/Topbar';
import { PullRefreshControl } from '@/src/common/components/PullRefreshControl';
import { Text } from '@/src/common/components/primitives/Text';
import { useEagerLoad } from '@/src/common/lib/navigation/useEagerLoad';
import { useFocusedRefresh } from '@/src/common/lib/navigation/useFocusedRefresh';
import { usePageTitle } from '@/src/common/lib/navigation/usePageTitle';
import { Atoms } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import useListNotifications from './hooks/useListNotifications';
import { useAcknowledgeNotifications } from './hooks/useUnreadNotificationCount';
import Notification from './Notification';
import type { NotificationData } from './utils';

export default function NotificationsScreen() {
  usePageTitle('Notifications');

  const enabled = useEagerLoad();
  const { items, isLoading, isRefreshing, refresh } =
    useListNotifications(enabled);
  const listRef = useRef<ListRef>(null);

  // A nav re-tap scrolls back to the top and refreshes.
  useFocusedRefresh(() => {
    listRef.current?.scrollToTop();
    refresh();
  });

  // Every notification on a loaded, focused list counts as seen, up to the
  // newest one shown.
  const acknowledge = useAcknowledgeNotifications();
  const focused = useIsFocused();
  const newestKey = items[0]?.triggerKey;

  useEffect(() => {
    if (focused && !isLoading && !isRefreshing && newestKey) {
      void acknowledge(newestKey);
    }
  }, [
    focused,
    isLoading,
    isRefreshing,
    // Reactions replace the notification object but keep its key, so we avoid
    // acknowledging the same notification again.
    newestKey,
    acknowledge,
  ]);

  return (
    <Screen>
      <Screen.PrimaryColumn>
        <List<NotificationData>
          ref={listRef}
          data={items}
          refreshControl={
            isWeb ? undefined : (
              <PullRefreshControl
                refreshing={isRefreshing}
                onRefresh={refresh}
              />
            )
          }
          keyExtractor={(notification) => notification.id}
          renderItem={({ item }) => <Notification notification={item} />}
          HeaderComponent={
            <Topbar title="Notifications" left={isWeb ? <></> : undefined} />
          }
          ListEmptyComponent={() =>
            !isLoading && (
              <View
                style={[
                  Atoms.flex_1,
                  Atoms.items_center,
                  Atoms.justify_center,
                  Atoms.p_lg,
                ]}
              >
                <Text color="muted">You have no notifications</Text>
              </View>
            )
          }
        />
      </Screen.PrimaryColumn>
    </Screen>
  );
}
