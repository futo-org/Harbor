import { usePressAnimation } from '@/src/common/lib/animation/usePressAnimation';
import { useWebHover } from '@/src/common/lib/useWebHover';
import {
  Atoms,
  BorderRadius,
  Spacing,
  type BorderRadiusToken,
  type FontWeightToken,
} from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import type { TextColor } from '@/src/common/theme/colors';
import type { Theme } from '@/src/common/theme/themes';
import { type Href, Link, router } from 'expo-router';
import {
  Animated,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { Text } from './Text';
import Icon, { type IconName, type IconRenderFn } from '../Icon';

type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'destructive';

type ButtonSize = 'sm' | 'md' | 'lg';

// `href` is redeclared as an expo-router Href; RNW types it as a string.
interface ButtonProps extends Omit<PressableProps, 'style' | 'href'> {
  onPress?: () => void;
  /** Renders the button as a link, so it can be opened in a new tab. */
  href?: Href;
  title: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  style?: PressableProps['style'];
  icon?: IconRenderFn | IconName;
  fullWidth?: boolean;
  disabled?: boolean;
}

const SIZE_CONFIG: Record<
  ButtonSize,
  {
    // Fixed, so icons of any set or size never change it
    height: number;
    paddingH: number;
    iconSize: number;
    borderRadius: BorderRadiusToken;
  }
> = {
  sm: {
    height: 30,
    paddingH: Spacing['md'],
    iconSize: 16,
    borderRadius: 'full',
  },
  md: {
    height: 46,
    paddingH: Spacing['xl'],
    iconSize: 20,
    borderRadius: 'full',
  },
  lg: {
    height: 58,
    paddingH: 24,
    iconSize: 24,
    borderRadius: 'full',
  },
};

export function Button({
  onPress,
  title,
  href,
  variant = 'primary',
  size = 'md',
  style,
  icon,
  fullWidth = false,
  disabled,
  ...props
}: ButtonProps) {
  const { theme } = useTheme();
  const { animatedStyle, onPressIn, onPressOut } = usePressAnimation();
  const { hovered, onHoverIn, onHoverOut } = useWebHover();

  const sizeConfig = SIZE_CONFIG[size];
  const borderRadius = BorderRadius[sizeConfig.borderRadius];
  const iconOnly = !!icon && !title;
  const isDisabled = !!disabled;
  const textColor = isDisabled ? 'muted' : textColorMap[variant];
  const hoverStyle =
    !isDisabled && hovered ? getHoverVariantStyle(theme, variant) : undefined;

  // Anchor for new-tab support; the click still routes in-app.
  const linkHref = href && !isDisabled ? Link.resolveHref(href) : undefined;
  const handlePress = (event?: { preventDefault?: () => void }) => {
    onPress?.();
    if (!href) return;
    event?.preventDefault?.();
    router.navigate(href);
  };

  const pressable = (
    <Pressable
      href={linkHref}
      onPress={isDisabled ? undefined : handlePress}
      onPressIn={isDisabled ? undefined : onPressIn}
      onPressOut={isDisabled ? undefined : onPressOut}
      onHoverIn={isDisabled ? undefined : onHoverIn}
      onHoverOut={isDisabled ? undefined : onHoverOut}
      disabled={isDisabled}
      hitSlop={8}
      style={(state) => [
        styles.base,
        Atoms.max_w_full,
        Atoms.border,
        fullWidth && Atoms.w_full,
        !fullWidth && styles.fitContent,
        {
          height: sizeConfig.height,
          borderRadius,
        },
        iconOnly
          ? { width: sizeConfig.height }
          : { paddingHorizontal: sizeConfig.paddingH },
        isDisabled
          ? [
              theme.atoms.box.raised.bg,
              theme.atoms.box.raised.border,
              Atoms.faded,
            ]
          : getVariantStyle(theme, variant),
        hoverStyle,
        typeof style === 'function' ? style(state) : style,
      ]}
      {...props}
    >
      <View style={[styles.content, Atoms.max_w_full]}>
        {icon &&
          (typeof icon === 'function' ? (
            icon({ size: sizeConfig.iconSize, color: textColor })
          ) : (
            <Icon name={icon} size={sizeConfig.iconSize} color={textColor} />
          ))}
        {!iconOnly && (
          <Text
            fontSize={size}
            fontWeight={FONT_WEIGHT}
            color={textColor}
            numberOfLines={1}
            style={Atoms.flex_shrink_1}
          >
            {title}
          </Text>
        )}
      </View>
    </Pressable>
  );

  return <Animated.View style={animatedStyle}>{pressable}</Animated.View>;
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: 'transparent',
  },
  fitContent: {
    alignSelf: 'flex-start',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});

const textColorMap: Record<ButtonVariant, TextColor> = {
  primary: 'light',
  secondary: 'accent',
  tertiary: 'primary',
  destructive: 'light',
};

const FONT_WEIGHT: FontWeightToken = 'semibold';

function getVariantStyle(
  theme: Theme,
  variant: ButtonVariant,
): StyleProp<ViewStyle> {
  const { box, outline, shadow, transparent } = theme.atoms;
  switch (variant) {
    case 'primary':
      return [box.accent.bg, box.accent.border, shadow.accent];
    case 'secondary':
      return [box.accent.bg_subtle, box.accent.border_subtle];
    case 'tertiary':
      return [transparent.bg, outline];
    case 'destructive':
      return [box.danger.bg, box.danger.border];
  }
}

function getHoverVariantStyle(
  theme: Theme,
  variant: ButtonVariant,
): StyleProp<ViewStyle> {
  const { box } = theme.atoms;
  switch (variant) {
    case 'primary':
      return box.accent.bg_hover;
    case 'secondary':
      return box.accent.bg_subtle_hover;
    case 'tertiary':
      return box.raised.bg;
    case 'destructive':
      return box.danger.bg_hover;
  }
}
