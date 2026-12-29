import { View } from 'react-native';
import { Text } from '@/src/common/components/primitives/Text';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';

export const PLACEHOLDER_HEADER_HEIGHT = 24;
export const PLACEHOLDER_LINE_HEIGHT = 12;
const PLACEHOLDER_HEIGHT =
  PLACEHOLDER_HEADER_HEIGHT + Spacing.xs + PLACEHOLDER_LINE_HEIGHT;

/** Stands in for a quote that is still loading or can't be shown. */
export function QuoteUnavailable({
  isLoading = false,
}: {
  isLoading?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        Atoms.p_md,
        Atoms.rounded_md,
        Atoms.mt_sm,
        theme.atoms.outline,
        Atoms.border,
      ]}
    >
      <View style={[Atoms.justify_center, { height: PLACEHOLDER_HEIGHT }]}>
        <Text color="muted">
          {isLoading ? 'Loading…' : 'This post is unavailable.'}
        </Text>
      </View>
    </View>
  );
}
