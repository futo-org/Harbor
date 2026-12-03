import { AVATAR_SIZE, Block } from '@/src/common/components/skeletons/Block';
import { SkeletonList } from '@/src/common/components/skeletons/SkeletonList';
import { useShimmerOpacity } from '@/src/common/components/skeletons/useShimmerOpacity';
import { Atoms } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

export const POST_SKELETON_LIST_COUNT = 6;

export function PostSkeleton() {
  const { theme } = useTheme();
  const animatedStyle = useShimmerOpacity();

  return (
    <Animated.View
      style={[
        Atoms.w_full,
        Atoms.px_md,
        Atoms.pt_md,
        Atoms.pb_md,
        Atoms.flex_row,
        Atoms.gap_md,
        animatedStyle,
        theme.atoms.box.primary.border,
        Atoms.border_b,
      ]}
    >
      <Block width={AVATAR_SIZE} height={AVATAR_SIZE} />
      <View style={[Atoms.flex_1, Atoms.gap_sm]}>
        <View style={[Atoms.flex_row, Atoms.gap_sm, Atoms.align_center]}>
          <Block width={120} />
          <Block width={60} />
          <Block width={40} />
        </View>
        <Block width="100%" />
        <Block width="80%" />
        <View style={[Atoms.flex_row, Atoms.gap_lg, Atoms.mt_sm]}>
          <Block width={28} height={14} />
          <Block width={28} height={14} />
          <Block width={28} height={14} />
        </View>
      </View>
    </Animated.View>
  );
}

export function PostSkeletonList() {
  return (
    <SkeletonList count={POST_SKELETON_LIST_COUNT}>
      <PostSkeleton />
    </SkeletonList>
  );
}
