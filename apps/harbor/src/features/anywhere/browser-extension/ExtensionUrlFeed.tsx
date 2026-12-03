import { Atoms, ZIndex } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import { ComposerInput } from '@/src/features/composer/ComposerInput';
import { ComposeSheet } from '@/src/features/composer/ComposeSheet';
import FeedList from '@/src/features/feed/FeedList';
import { useAttributionFeed } from '@/src/features/feed/hooks/useAttributionFeed';
import type { v2 } from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { View } from 'react-native';
import { AnywhereCard } from '../AnywhereCard';
import { useAnywhereCommentCount } from '../hooks/useAnywhereCommentCount';
import { useAnywhereLink } from '../hooks/useAnywhereLink';

/** Room under the list for the composer fixed to the bottom. */
const COMPOSER_BAR_HEIGHT = 72;

/** The posts about the page in the tab, with a composer when signed in. */
export function ExtensionUrlFeed({
  url,
  known,
  canPost,
}: {
  url: string;
  /** What the tab says of the page, when it is the page itself. */
  known?: Partial<v2.Link>;
  canPost: boolean;
}) {
  const { theme } = useTheme();
  const feed = useAttributionFeed(url);
  // From the tab, or from a post about it when the tab is a Harbor page.
  const { link, loading } = useAnywhereLink(
    url,
    known ?? feed.items[0]?.attributedLink,
  );
  const commentCount = useAnywhereCommentCount(
    url,
    feed.isLoading ? undefined : feed.items.length,
  );
  const [composing, setComposing] = useState<{ attachImage?: boolean }>();

  return (
    <>
      <FeedList
        feed={feed}
        ListHeaderComponent={
          link ? (
            <AnywhereCard
              link={link}
              loading={loading}
              compact
              commentCount={commentCount}
            />
          ) : null
        }
        emptyMessage="No posts about this page yet"
        contentContainerStyle={{ paddingBottom: COMPOSER_BAR_HEIGHT }}
      />
      {composing ? (
        <ComposeSheet
          attributedTo={link}
          attachOnMount={composing.attachImage}
          onPostCreated={() => {}}
          onClose={() => setComposing(undefined)}
        />
      ) : null}
      {canPost ? (
        <View
          style={[
            Atoms.fixed,
            theme.atoms.box.primary.border,
            Atoms.border_t,
            {
              bottom: 0,
              left: 0,
              right: 0,
              zIndex: ZIndex.raised,
            },
          ]}
        >
          <ComposerInput onCompose={setComposing} />
        </View>
      ) : null}
    </>
  );
}
