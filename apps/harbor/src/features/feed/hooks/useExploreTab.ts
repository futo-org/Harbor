import { router } from 'expo-router';
import { useState } from 'react';
import { Routes } from '@/src/common/constants/routes';
import { emitFocusedRefresh } from '@/src/common/lib/navigation/useFocusedRefresh';
import { isWeb } from '@/src/common/util/platform';
import { type ExploreTab, isExploreTab } from '@/src/features/feed/FeedTabs';
import type { FeedTab } from '@/src/features/feed/hooks/feedCache';

/**
 * Explore page tabs are not persisted
 * On web the URL owns it
 * On native it is a plain screen state seeded from the route.
 */
export function useExploreTab(routeTab: ExploreTab) {
  const [nativeTab, setNativeTab] = useState<ExploreTab>(routeTab);
  const tab = isWeb ? routeTab : nativeTab;

  const onTabPress = (next: FeedTab) => {
    if (next === tab) {
      emitFocusedRefresh();
      return;
    }

    // needed as a type guard
    if (!isExploreTab(next)) return;

    if (isWeb) {
      router.navigate(
        next === 'people'
          ? Routes.tabs.explore.people
          : Routes.tabs.explore.index,
      );
    } else {
      setNativeTab(next);
    }
  };

  return { tab, onTabPress };
}
