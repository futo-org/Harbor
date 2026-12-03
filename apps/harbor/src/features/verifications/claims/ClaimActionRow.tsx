import { Pressable, View } from 'react-native';
import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';

// An action row styled like a claim list row.
export function ClaimActionRow({
  title,
  subtitle,
  onPress,
}: {
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ hovered, pressed }) => [
        (hovered || pressed) && theme.atoms.box.primary.bg_hover,
      ]}
    >
      <View
        style={[
          Atoms.flex_row,
          Atoms.align_center,
          Atoms.gap_md,
          Atoms.pl_lg,
          Atoms.pr_lg,
          Atoms.pt_md,
          Atoms.pb_md,
          theme.atoms.box.primary.border,
          Atoms.border_b,
        ]}
      >
        <View style={Atoms.flex_1}>
          <Text fontWeight="semibold" color="accent" selectable={false}>
            {title}
          </Text>
          {subtitle ? (
            <Text
              variant="small"
              color="secondary"
              fontWeight="regular"
              selectable={false}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Icon name="chevronForward" size={28} color="muted" />
      </View>
    </Pressable>
  );
}
