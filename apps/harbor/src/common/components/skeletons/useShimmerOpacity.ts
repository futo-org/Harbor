import { useContext, useEffect } from 'react';
import {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { PageActiveContext } from '@/src/common/components/PagerView/PageActiveContext';

export const PULSE_MS = 900;

export function useShimmerOpacity() {
  // A running animation makes Reanimated commit the whole tree every frame, so
  // skeletons on a pager page that isn't showing stay static.
  const animate = useContext(PageActiveContext);
  const opacity = useSharedValue(0.5);
  useEffect(() => {
    if (!animate) return;
    opacity.value = withRepeat(
      withTiming(1, { duration: PULSE_MS, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
    return () => cancelAnimation(opacity);
  }, [opacity, animate]);
  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}
