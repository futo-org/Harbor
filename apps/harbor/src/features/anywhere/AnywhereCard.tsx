import type { v2 } from '@polycentric/react-native-sdk';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Text } from '@/src/common/components/primitives/Text';
import { Block } from '@/src/common/components/skeletons/Block';
import { useShimmerOpacity } from '@/src/common/components/skeletons/useShimmerOpacity';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { LinkCard } from '@/src/features/post/content/LinkCard';
import { COMPACT_IMAGE_WIDTH } from '@/src/features/post/content/LinkPreviewCard';
import { commentCountLabel } from './hooks/useAnywhereCommentCount';

/** The page the posts below are about. */
export function AnywhereCard({
  link,
  loading,
  skeleton,
  compact,
  commentCount,
}: {
  /** How many comments the page has; its line is held open until known. */
  commentCount?: number;
  /** For narrow views: the image beside the text, not over it. */
  compact?: boolean;
} & (
  | {
      link: v2.Link;
      /** Stands in for the card while what it shows is being fetched. */
      loading?: boolean;
      skeleton?: never;
    }
  | { skeleton: true; link?: never; loading?: never }
)) {
  return (
    <View style={[Atoms.px_md, Atoms.pb_md]}>
      {skeleton || loading ? (
        <AnywhereCardSkeleton compact={compact} />
      ) : (
        <LinkCard link={link} compact={compact} />
      )}
      <Text color="muted" style={Atoms.mt_md}>
        {commentCount === undefined
          ? '\u00A0'
          : commentCountLabel(commentCount)}
      </Text>
    </View>
  );
}

function AnywhereCardSkeleton({ compact }: { compact?: boolean }) {
  const { theme } = useTheme();
  const animatedStyle = useShimmerOpacity();
  const image = theme.colors.box.raised.bg;

  return (
    <Animated.View
      accessibilityLabel="Loading page details"
      style={[
        Atoms.rounded_md,
        Atoms.mt_md,
        Atoms.overflow_hidden,
        compact && Atoms.flex_row,
        animatedStyle,
        theme.atoms.outline,
        Atoms.border,
      ]}
    >
      {compact ? null : (
        <View
          style={[Atoms.w_full, { aspectRatio: 1.91, backgroundColor: image }]}
        />
      )}
      <View style={[Atoms.p_md, Atoms.gap_sm, compact && Atoms.flex_1]}>
        <Block width={96} />
        <Block width="80%" />
        <Block width="100%" />
        <Block width="60%" />
      </View>
      {compact ? (
        <View style={{ width: COMPACT_IMAGE_WIDTH, backgroundColor: image }} />
      ) : null}
    </Animated.View>
  );
}
