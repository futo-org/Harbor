import { StyleSheet, View } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { Image } from '@/src/common/components/Image/Image';
import { Atoms } from '@/src/common/theme/tokens';
import { PANE_HEIGHT } from '../constants';
import type { ResolvedImageSource } from '../resolveImageSources';

export function ImagePane({
  source,
  paneX,
  isCurrent,
  offsetX,
  scale,
  translateX,
  translateY,
  dismissY,
}: {
  source: ResolvedImageSource | null;
  /** This pane's resting X within the strip (index × screen width). */
  paneX: number;
  isCurrent: boolean;
  offsetX: SharedValue<number>;
  scale: SharedValue<number>;
  translateX: SharedValue<number>;
  translateY: SharedValue<number>;
  dismissY: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const stripX = offsetX.value + paneX;

    return {
      transform: isCurrent
        ? [
            { translateX: stripX + translateX.value },
            { translateY: translateY.value + dismissY.value },
            { scale: scale.value },
          ]
        : [{ translateX: stripX }],
    };
  });

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        Atoms.items_center,
        Atoms.justify_center,
        style,
      ]}
    >
      <View
        style={[
          Atoms.items_center,
          Atoms.justify_center,
          { width: '100%', height: `${PANE_HEIGHT * 100}%` },
        ]}
      >
        <View
          style={[
            Atoms.w_full,
            { aspectRatio: source?.aspectRatio ?? 1, maxHeight: '100%' },
            // Gesture Handler sets `none` on the gesture view, which hides
            // iOS's long-press "Save Image" callout on web
            { WebkitTouchCallout: 'default' },
          ]}
        >
          <Image
            uris={source?.uris ?? []}
            contentFit="contain"
            priority={isCurrent ? 'high' : 'low'}
            style={[Atoms.w_full, Atoms.h_full]}
          />
        </View>
      </View>
    </Animated.View>
  );
}
