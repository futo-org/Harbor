import type { Href } from 'expo-router';
import { useMemo } from 'react';
import {
  type GestureResponderEvent,
  Linking,
  Pressable,
  View,
} from 'react-native';
import { Image } from '@/src/common/components/Image/Image';
import { Text } from '@/src/common/components/primitives/Text';
import { Routes } from '@/src/common/constants/routes';
import { useCardLinkPress } from '@/src/common/lib/navigation/useCardLinkPress';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { proxiedImageUrls } from '@/src/common/lib/polycentric-hooks/media';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { urlHost } from '@/src/common/util/anywhere-url';
import { isWeb } from '@/src/common/util/platform';
import {
  commentCountLabel,
  rememberCommentCount,
} from './hooks/useAnywhereCommentCount';
import { rememberAnywhereLink, useAnywhereLink } from './hooks/useAnywhereLink';
import type { AnywhereFeedItem } from './hooks/useAttributedToFeed';

const THUMBNAIL_SIZE = 80;

/**
 * A commented-on web page in a list; opens its comments, while the thumbnail
 * opens the page itself.
 */
export function AnywhereRow({ link: known, postCount }: AnywhereFeedItem) {
  const { theme } = useTheme();
  const polycentric = usePolycentric();
  const unfurled = useAnywhereLink(
    known.title && known.image ? undefined : known.url,
    known,
  );
  const link = unfurled.link ?? known;
  // Through the server's image proxy, as link previews are.
  const imageUris = useMemo(
    () => (link.image ? proxiedImageUrls(polycentric, link.image) : []),
    [polycentric, link.image],
  );

  const cardLinkProps = useCardLinkPress(
    Routes.tabs.anywhere.url(link.url) as Href,
    () => {
      rememberCommentCount(link.url, postCount);
      rememberAnywhereLink(link);
    },
  );

  return (
    <Pressable
      accessibilityRole="link"
      {...cardLinkProps}
      style={({ pressed }) => [
        Atoms.flex_row,
        Atoms.align_center,
        Atoms.gap_md,
        Atoms.px_lg,
        Atoms.py_md,
        theme.atoms.box.primary.border,
        Atoms.border_b,
        pressed && Atoms.faded_subtle,
      ]}
    >
      <View style={[Atoms.flex_1, Atoms.gap_xs]}>
        <Text fontWeight="bold" numberOfLines={2}>
          {link.title || link.url}
        </Text>
        <Text color="muted" numberOfLines={1}>
          {commentCountLabel(postCount)} · {urlHost(link.url) ?? link.url}
        </Text>
      </View>
      <Pressable
        // The Pressable keeps the click from the row and lets the browser
        // follow the link.
        {...(isWeb
          ? { href: link.url, hrefAttrs: { target: '_blank' } }
          : {
              onPress: (e: GestureResponderEvent) => {
                e.stopPropagation?.();
                void Linking.openURL(link.url).catch(() => {});
              },
            })}
        style={({ pressed }) => [
          Atoms.rounded_md,
          Atoms.overflow_hidden,
          {
            width: THUMBNAIL_SIZE,
            height: THUMBNAIL_SIZE,
            backgroundColor: theme.colors.box.raised.bg,
          },
          pressed && Atoms.faded_subtle,
        ]}
      >
        {imageUris.length > 0 ? (
          <Image
            uris={imageUris}
            contentFit="cover"
            style={{ width: THUMBNAIL_SIZE, height: THUMBNAIL_SIZE }}
          />
        ) : null}
      </Pressable>
    </Pressable>
  );
}
