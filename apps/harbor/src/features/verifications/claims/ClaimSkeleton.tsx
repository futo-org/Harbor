import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { AVATAR_SIZE_MAP } from '@/src/common/components/Avatar/Avatar';
import { Block } from '@/src/common/components/skeletons/Block';
import { SkeletonList } from '@/src/common/components/skeletons/SkeletonList';
import { useShimmerOpacity } from '@/src/common/components/skeletons/useShimmerOpacity';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';

const AVATAR_SIZE = AVATAR_SIZE_MAP.sm;

/** Placeholder for a `ClaimListItem`: author line, title, and chips. */
export function ClaimSkeleton() {
  const { theme } = useTheme();
  const animatedStyle = useShimmerOpacity();

  return (
    <Animated.View
      style={[
        Atoms.gap_sm,
        Atoms.px_lg,
        Atoms.py_md,
        animatedStyle,
        theme.atoms.box.primary.border,
        Atoms.border_b,
      ]}
    >
      <View style={[Atoms.flex_row, Atoms.align_center, Atoms.gap_sm]}>
        <Block width={AVATAR_SIZE} height={AVATAR_SIZE} />
        <Block width={100} />
        <Block width={60} />
      </View>
      <Block width={180} />
      <View style={[Atoms.flex_row, Atoms.gap_sm]}>
        <Block width={72} height={24} />
        <Block width={56} height={24} />
      </View>
    </Animated.View>
  );
}

export function ClaimSkeletonList({ count = 4 }: { count?: number }) {
  return (
    <SkeletonList count={count}>
      <ClaimSkeleton />
    </SkeletonList>
  );
}
