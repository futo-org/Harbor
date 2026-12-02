import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
import { Atoms, Spacing, useTheme } from '@/src/common/theme';
import { Pressable, View } from 'react-native';

/** Last step: whether to also block whoever posted the reported content. */
export function ReportBlockStep({
  name,
  checked,
  onChange,
  disabled,
}: {
  /** Display name of the user the block would apply to. */
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
}) {
  const { theme } = useTheme();

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={({ hovered }) => [
        Atoms.flex_row,
        Atoms.items_center,
        Atoms.justify_between,
        Atoms.gap_md,
        Atoms.p_md,
        Atoms.pl_lg,
        Atoms.rounded_md,
        hovered
          ? theme.atoms.box.secondary.bg_hover
          : theme.atoms.box.secondary.bg,
        disabled && Atoms.faded,
      ]}
    >
      <View style={[Atoms.flex_1, Atoms.gap_2xs]}>
        <Text fontWeight="bold">{`Block ${name}`}</Text>
        <Text variant="small" color="muted">
          Their posts and interactions are removed from your feeds. You can
          unblock them in Settings.
        </Text>
      </View>
      <View
        style={[
          Atoms.items_center,
          Atoms.justify_center,
          theme.atoms.outline_strong,
          checked && theme.atoms.box.accent.bg,
          {
            width: Spacing.xl,
            height: Spacing.xl,
            borderRadius: Spacing.xs,
            borderWidth: Spacing['2xs'],
          },
        ]}
      >
        {checked ? (
          <Icon name="checkmarkSharp" size={14} color="light" />
        ) : null}
      </View>
    </Pressable>
  );
}
