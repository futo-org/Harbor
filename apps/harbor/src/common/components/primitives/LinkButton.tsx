import { usePressAnimation } from '@/src/common/lib/animation/usePressAnimation';
import { useWebHover } from '@/src/common/lib/useWebHover';
import { Atoms, type FontWeightToken } from '@/src/common/theme/tokens';
import type { TextColor } from '@/src/common/theme/colors';
import { type Href, Link, router } from 'expo-router';
import {
  Animated,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Text, type TextVariant } from './Text';
import { type IconName, type IconRenderFn, renderIcon } from '../Icon';

interface LinkButtonProps extends Omit<PressableProps, 'style' | 'href'> {
  onPress?: () => void;
  href?: Href;
  title: string;
  color?: TextColor;
  icon?: IconName | IconRenderFn;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  variant?: TextVariant;
  fontWeight?: FontWeightToken;
  underlineOnHover?: boolean;
}

export function LinkButton({
  onPress,
  href,
  title,
  color = 'accent',
  icon,
  style,
  containerStyle,
  variant = 'body',
  fontWeight = 'semibold',
  underlineOnHover = false,
  disabled,
  ...props
}: LinkButtonProps) {
  const { animatedStyle, onPressIn, onPressOut } = usePressAnimation();
  const { hovered, onHoverIn, onHoverOut } = useWebHover();

  const linkHref = href && !disabled ? Link.resolveHref(href) : undefined;
  const handlePress = (event?: { preventDefault?: () => void }) => {
    onPress?.();
    if (!href) return;
    event?.preventDefault?.();
    router.navigate(href);
  };

  return (
    <Animated.View style={[animatedStyle, containerStyle]}>
      <Pressable
        href={linkHref}
        onPress={handlePress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        onHoverIn={onHoverIn}
        onHoverOut={onHoverOut}
        disabled={disabled}
        style={[
          Atoms.flex_row,
          Atoms.items_center,
          Atoms.justify_center,
          Atoms.gap_xs,
          style,
        ]}
        hitSlop={8}
        {...props}
      >
        {icon && renderIcon(icon, { size: 14, color })}
        <Text
          variant={variant}
          fontWeight={fontWeight}
          color={color}
          style={
            hovered && underlineOnHover && !disabled
              ? { textDecorationLine: 'underline' }
              : undefined
          }
        >
          {title}
        </Text>
      </Pressable>
    </Animated.View>
  );
}
