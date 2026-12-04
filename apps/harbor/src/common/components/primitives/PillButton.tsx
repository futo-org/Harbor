import {
  Animated,
  Pressable,
  type PressableProps,
  StyleSheet,
} from 'react-native';
import { usePressAnimation } from '@/src/common/lib/animation/usePressAnimation';
import type { TextColor } from '@/src/common/theme/colors';
import { useTheme } from '@/src/common/theme/provider';
import type { FontWeightToken } from '@/src/common/theme/tokens';
import { type IconName, type IconRenderFn, renderIcon } from '../Icon';
import { Text } from './Text';

type SmallButtonVariant = 'primary' | 'secondary' | 'destructive';

interface SmallButtonProps extends Omit<PressableProps, 'style'> {
  onPress: () => void;
  title: string;
  variant?: SmallButtonVariant;
  icon?: IconName | IconRenderFn;
}

const textColorMap: Record<SmallButtonVariant, TextColor> = {
  primary: 'light',
  secondary: 'accent',
  destructive: 'danger',
};

const FONT_WEIGHT: FontWeightToken = 'semibold';

export function PillButton({
  onPress,
  title,
  variant = 'primary',
  icon,
  ...props
}: SmallButtonProps) {
  const { theme } = useTheme();
  const { animatedStyle, onPressIn, onPressOut } = usePressAnimation();

  const variantStyle = (() => {
    switch (variant) {
      case 'primary':
        return theme.atoms.box.raised.bg;
      case 'secondary':
        return theme.atoms.box.accent.bg_subtle;
      case 'destructive':
        return theme.atoms.box.danger.bg_subtle;
    }
  })();

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={[styles.base, variantStyle]}
        hitSlop={8}
        {...props}
      >
        {icon && renderIcon(icon, { size: 14, color: textColorMap[variant] })}
        <Text fontWeight={FONT_WEIGHT} color={textColorMap[variant]}>
          {title}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
});
