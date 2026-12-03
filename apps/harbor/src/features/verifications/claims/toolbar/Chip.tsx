import { Atoms } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import type { ReactNode } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';

// Shared pill container for toolbar chips (non-interactive). Plain content
// gets a roomier left pad; chips with a round leading element pass `pl_xs`.
export function Chip({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        Atoms.flex_row,
        Atoms.align_center,
        Atoms.gap_sm,
        Atoms.rounded_full,
        Atoms.pt_xs,
        Atoms.pb_xs,
        Atoms.pl_md,
        Atoms.pr_md,
        theme.atoms.box.primary.border,
        Atoms.border,
        style,
      ]}
    >
      {children}
    </View>
  );
}
