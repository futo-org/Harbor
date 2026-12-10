import {
  Animated,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { usePressAnimation } from '@/src/common/lib/animation/usePressAnimation';
import { useWebHover } from '@/src/common/lib/useWebHover';
import type { TextColor } from '@/src/common/theme/colors';
import { useTheme } from '@/src/common/theme/provider';
import {
  Atoms,
  BorderRadius,
  type BorderRadiusToken,
} from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import { type IconName, type IconRenderFn, renderIcon } from '../Icon';

type IconButtonSize = 'sm' | 'md' | 'lg';
type IconButtonVariant = 'filled' | 'ghost' | 'overlay';

interface IconButtonProps {
  icon: IconName | IconRenderFn;
  onPress: () => void;
  disabled?: boolean;
  size?: IconButtonSize;
  variant?: IconButtonVariant;
  iconColor?: TextColor;
  borderRadius?: BorderRadiusToken;
  style?: StyleProp<ViewStyle>;
  /** Remove container padding (ghost variant only) */
  compact?: boolean;
  accessibilityLabel?: string;
  hitSlop?: PressableProps['hitSlop'];
}

const SIZE_CONFIG: Record<
  IconButtonSize,
  { containerSize: number; iconSize: number }
> = {
  sm: { containerSize: 32, iconSize: 16 },
  md: { containerSize: 40, iconSize: 22 },
  lg: { containerSize: 48, iconSize: 26 },
};

export function IconButton({
  icon,
  onPress,
  disabled = false,
  size = 'md',
  variant = 'filled',
  iconColor = variant === 'overlay' ? 'light' : 'primary',
  borderRadius,
  style,
  compact = false,
  ...props
}: IconButtonProps) {
  const { theme } = useTheme();
  const { animatedStyle, onPressIn, onPressOut } = usePressAnimation();
  const { hovered, onHoverIn, onHoverOut } = useWebHover();

  const sizeConfig = SIZE_CONFIG[size];
  const resolvedBorderRadius = borderRadius
    ? BorderRadius[borderRadius]
    : sizeConfig.containerSize / 2;

  const iconElement = renderIcon(icon, {
    size: sizeConfig.iconSize,
    color: iconColor,
  });

  const { box } = theme.atoms;
  const showChrome = !(variant === 'ghost' && compact);
  const surfaceFill =
    variant === 'overlay'
      ? theme.atoms.backdrop.modal
      : variant === 'ghost'
        ? hovered && box.raised.bg
        : hovered
          ? box.raised.bg_hover
          : box.raised.bg;

  return (
    <Animated.View pointerEvents="box-none" style={[animatedStyle, style]}>
      <Pressable
        disabled={disabled}
        onPress={onPress}
        onPressIn={disabled ? undefined : onPressIn}
        onPressOut={disabled ? undefined : onPressOut}
        onHoverIn={disabled ? undefined : onHoverIn}
        onHoverOut={disabled ? undefined : onHoverOut}
        style={[
          styles.hitArea,
          {
            width: sizeConfig.containerSize,
            height: sizeConfig.containerSize,
            borderRadius: resolvedBorderRadius,
            ...(isWeb
              ? ({ cursor: disabled ? 'default' : 'pointer' } as ViewStyle)
              : {}),
          },
          hovered && Atoms.faded_subtle,
        ]}
        {...props}
      >
        {showChrome ? (
          <View
            style={[
              styles.surface,
              variant !== 'overlay' && [box.raised.border, Atoms.border],
              { borderRadius: resolvedBorderRadius },
              surfaceFill,
            ]}
          >
            {iconElement}
          </View>
        ) : (
          iconElement
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hitArea: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  surface: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
