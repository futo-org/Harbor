import { Image } from 'expo-image';
import type { Ref } from 'react';
import {
  type LayoutChangeEvent,
  type StyleProp,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import HARBOR_LOGO from '@/src/common/assets/images/harbor-logo-256.png';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { Text } from '@/src/common/components/primitives/Text';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { ScreenshotContext } from '@/src/common/lib/ScreenshotContext';
import { usePendingScreenshotImage } from '@/src/common/lib/usePendingScreenshotImage';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { Atoms } from '@/src/common/theme/tokens';
import { PostContent } from '../content/PostContent';
import { formatFullTimestamp } from '../formatFullTimestamp';
import { PostAuthor } from '../PostAuthor';
import { PostToolbar } from '../toolbar/PostToolbar';

const CARD_WIDTH = 500;

export function PostScreenshotCard({
  post,
  pendingImages,
  ref,
  onLayout,
  style,
}: {
  post: PostData;
  pendingImages: Set<string>;
  ref?: Ref<ViewInstance>;
  onLayout?: (event: LayoutChangeEvent) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();

  return (
    <View
      ref={ref}
      collapsable={false}
      onLayout={onLayout}
      style={[styles.card, style]}
    >
      <ScreenshotContext value={pendingImages}>
        <View style={styles.header}>
          <ProfileAvatar identityKey={post.identity} size="md" />
          <View style={styles.author}>
            <PostAuthor identity={post.identity} stacked />
          </View>
          <HarborLogo />
        </View>
        <PostContent post={post} hideReplyingTo={false} compactLinkPreview />
        <Text color="muted">{formatFullTimestamp(post.createdAt)}</Text>
        <PostToolbar post={post} />
      </ScreenshotContext>
    </View>
  );
}

function HarborLogo() {
  const styles = useStyles();
  const { settleImage } = usePendingScreenshotImage('harbor-logo');

  return (
    <Image
      source={HARBOR_LOGO}
      contentFit="contain"
      onDisplay={settleImage}
      style={styles.logo}
    />
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    card: [
      Atoms.px_md,
      Atoms.pt_md,
      Atoms.pb_xs,
      Atoms.gap_sm,
      theme.atoms.box.primary.bg,
      { width: CARD_WIDTH },
    ],
    header: [Atoms.flex_row, Atoms.align_center, Atoms.gap_md],
    author: [Atoms.flex_1, Atoms.gap_2xs],
    logo: { width: 36, height: 36 },
  }),
);
