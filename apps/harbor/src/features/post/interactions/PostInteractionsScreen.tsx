import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { Screen } from '@/src/common/components/layout/Layout';
import { PagerView } from '@/src/common/components/PagerView/PagerView';
import { Text } from '@/src/common/components/primitives/Text';
import { Tabs } from '@/src/common/components/tabs/Tabs';
import { Routes } from '@/src/common/constants/routes';
import { useCanReturn } from '@/src/common/lib/navigation/openWithReturn';
import { replacePath } from '@/src/common/lib/navigation/replacePath';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { Atoms } from '@/src/common/theme/tokens';
import { FeedPage } from '@/src/features/feed/FeedPage';
import { usePostById } from '@/src/features/post/hooks/usePostById';
import { PostRepostersList } from './PostRepostersList';
import { usePostQuotesFeed } from './usePostQuotesFeed';

type PostInteractionsMode = 'quotes' | 'reposts';

const INTERACTION_TABS: readonly PostInteractionsMode[] = ['quotes', 'reposts'];
const INTERACTION_TAB_LABELS: Record<PostInteractionsMode, string> = {
  quotes: 'Quotes',
  reposts: 'Reposts',
};

export default function PostInteractionsScreen({
  mode,
}: {
  mode: PostInteractionsMode;
}) {
  const {
    identityId,
    keyFingerprint,
    sequence = '',
  } = useLocalSearchParams<{
    identityId: string;
    keyFingerprint: string;
    sequence: string;
  }>();
  const [tab, setTab] = useState<PostInteractionsMode>(mode);
  const canReturn = useCanReturn();
  const { post, isLoading } = usePostById(
    identityId,
    keyFingerprint,
    BigInt(sequence),
  );

  const goBack = () => {
    if (canReturn && router.canGoBack()) router.back();
    else router.replace(Routes.tabs.post(identityId, keyFingerprint, sequence));
  };

  if (!post) {
    return (
      <Screen>
        <Screen.PrimaryColumn>
          <Screen.Topbar title="Post activity" onBack={goBack} />
          {isLoading ? null : (
            <View style={[Atoms.items_center, Atoms.py_3xl]}>
              <Text color="muted">Post not found.</Text>
            </View>
          )}
        </Screen.PrimaryColumn>
      </Screen>
    );
  }

  const selectTab = (next: PostInteractionsMode) => {
    setTab(next);
    replacePath(
      next === 'quotes'
        ? Routes.tabs.postQuotes(identityId, keyFingerprint, sequence)
        : Routes.tabs.postReposts(identityId, keyFingerprint, sequence),
    );
  };

  const renderTabBar = ({
    dragProgress,
  }: {
    dragProgress: SharedValue<number>;
  }) => (
    <>
      <Screen.Topbar title="Post activity" onBack={goBack} />
      <Tabs progress={dragProgress}>
        {INTERACTION_TABS.map((value) => (
          <Tabs.Tab
            key={value}
            active={tab === value}
            onPress={() => selectTab(value)}
          >
            {INTERACTION_TAB_LABELS[value]}
          </Tabs.Tab>
        ))}
      </Tabs>
    </>
  );

  return (
    <Screen>
      <Screen.PrimaryColumn>
        <PagerView
          values={INTERACTION_TABS}
          active={tab}
          onChange={selectTab}
          renderTabBar={renderTabBar}
        >
          <QuotesPage post={post} active={tab === 'quotes'} />
          <PostRepostersList post={post} active={tab === 'reposts'} />
        </PagerView>
      </Screen.PrimaryColumn>
    </Screen>
  );
}

function QuotesPage({ post, active }: { post: PostData; active: boolean }) {
  const feed = usePostQuotesFeed(post, active);

  return <FeedPage feed={feed} active={active} emptyMessage="No quotes yet" />;
}
