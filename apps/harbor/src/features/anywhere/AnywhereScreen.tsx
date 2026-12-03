import { List } from '@/src/common/components/List/List';
import type { ListRef } from '@/src/common/components/List/types';
import { ListEmpty } from '@/src/common/components/ListEmpty';
import { Screen } from '@/src/common/components/layout/Layout';
import Topbar from '@/src/common/components/layout/Topbar';
import { TopbarSettingsButton } from '@/src/common/components/layout/topbar/SettingsButton';
import { Text } from '@/src/common/components/primitives/Text';
import { Routes } from '@/src/common/constants/routes';
import { PullRefreshControl } from '@/src/common/components/PullRefreshControl';
import { useFocusedRefresh } from '@/src/common/lib/navigation/useFocusedRefresh';
import { useHead } from '@/src/common/lib/head/useHead';
import { anywhereHead } from '@/src/features/anywhere/head';
import { Atoms } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import { isWeb } from '@/src/common/util/platform';
import { Link } from 'expo-router';
import { useRef } from 'react';
import { View } from 'react-native';
import { AnywhereRow } from './AnywhereRow';
import { AnywhereUrlField } from './AnywhereUrlBar';
import {
  type AnywhereFeedItem,
  useAttributedToFeed,
} from './hooks/useAttributedToFeed';

/**
 * Where Harbor Anywhere starts: the address field, over the pages with the
 * most comments.
 */
export default function AnywhereScreen() {
  useHead(anywhereHead);
  const { theme } = useTheme();
  const { pages, isLoading, loadMore, refresh } = useAttributedToFeed();
  const listRef = useRef<ListRef>(null);
  // A nav re-tap scrolls back to the top and refreshes.
  useFocusedRefresh(() => {
    listRef.current?.scrollToTop();
    refresh();
  });

  return (
    <Screen>
      <Screen.PrimaryColumn>
        <List<AnywhereFeedItem>
          ref={listRef}
          data={pages}
          refreshControl={
            isWeb ? undefined : (
              <PullRefreshControl refreshing={isLoading} onRefresh={refresh} />
            )
          }
          keyExtractor={(page) => page.link.url}
          renderItem={({ item }) => <AnywhereRow {...item} />}
          onEndReached={loadMore}
          HeaderComponent={
            isWeb ? (
              <>
                <Topbar title="Anywhere" left={<></>} />
                <View
                  style={[
                    // As the search bar on Explore.
                    Atoms.px_lg,
                    Atoms.py_md,
                    theme.atoms.box.primary.bg,
                    theme.atoms.box.primary.border,
                    Atoms.border_b,
                  ]}
                >
                  <AnywhereUrlField />
                </View>
              </>
            ) : (
              <Screen.Topbar
                center={<AnywhereUrlField />}
                right={<TopbarSettingsButton />}
              />
            )
          }
          ListHeaderComponent={
            pages.length > 0 ? (
              <Text
                variant="title"
                fontSize={24}
                lineHeight="xl"
                style={[Atoms.px_lg, Atoms.pt_lg, Atoms.pb_sm]}
                accessibilityRole="header"
              >
                Most commented
              </Text>
            ) : null
          }
          ListEmptyComponent={() =>
            !isLoading && (
              <ListEmpty>
                <Text color="muted" style={Atoms.text_center}>
                  Enter a web address to comment on that page, or comment beside
                  the page itself with the{' '}
                  <Link
                    className="underlineOnHover"
                    href={Routes.tabs.anywhere.browserExtension.index}
                  >
                    <Text color="accent">browser extension</Text>
                  </Link>
                </Text>
              </ListEmpty>
            )
          }
        />
      </Screen.PrimaryColumn>
    </Screen>
  );
}
