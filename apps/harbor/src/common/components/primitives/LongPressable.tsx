import { useRef, useState } from 'react';
import { Pressable, type PressableProps } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { isWeb } from '@/src/common/util/platform';
import { playLongPressHaptic } from '@/src/common/util/playLongPressHaptic';

const LONG_PRESS_DELAY_MS = 300;
const PRESS_DELAY_MS = 150;
const SHRINK_DURATION_MS = LONG_PRESS_DELAY_MS - PRESS_DELAY_MS;
const HELD_SCALE = 0.95;
const RELEASE_DURATION_MS = 150;
const BOUNCE_DURATION_MS = 400;
const BOUNCE_DAMPING_RATIO = 0.4;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A Pressable that shrinks while held and bounces back with a haptic when
 * `onLongPress` fires. Use it wherever something has a long press, so every
 * long press feels the same. A plain Pressable on web.
 */
export function LongPressable({
  style,
  onLongPress,
  ...props
}: Omit<
  PressableProps,
  'unstable_pressDelay' | 'delayLongPress' | 'onPressIn' | 'onPressOut'
>) {
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const hasLongPressedRef = useRef(false);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  if (isWeb || !onLongPress) {
    return <Pressable style={style} {...props} />;
  }

  return (
    <AnimatedPressable
      {...props}
      unstable_pressDelay={PRESS_DELAY_MS}
      delayLongPress={SHRINK_DURATION_MS}
      onPressIn={(e) => {
        hasLongPressedRef.current = false;
        setPressed(true);

        // Skip shrinking on quick taps: Pressable fires the delayed onPressIn on release.
        if (e.nativeEvent.touches.length === 0) return;

        scale.value = withTiming(HELD_SCALE, {
          duration: SHRINK_DURATION_MS,
          easing: Easing.out(Easing.quad),
        });
      }}
      onLongPress={(e) => {
        hasLongPressedRef.current = true;
        playLongPressHaptic();
        scale.value = withSpring(1, {
          duration: BOUNCE_DURATION_MS,
          dampingRatio: BOUNCE_DAMPING_RATIO,
        });
        onLongPress(e);
      }}
      onPressOut={() => {
        setPressed(false);

        // No release animation after a long press: the bounce is already
        // running
        if (!hasLongPressedRef.current) {
          scale.value = withTiming(1, { duration: RELEASE_DURATION_MS });
        }
      }}
      // Animated components don't take a style function, so this resolves it.
      // Only react-native-web reports hover
      style={[
        typeof style === 'function'
          ? style({ pressed, hovered: false })
          : style,
        animatedStyle,
      ]}
    />
  );
}
