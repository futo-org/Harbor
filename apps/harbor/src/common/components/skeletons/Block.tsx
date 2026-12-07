import { View } from 'react-native';
import { AVATAR_SIZE_MAP } from '@/src/common/components/Avatar/Avatar';
import { useTheme } from '@/src/common/theme/provider';

export const AVATAR_SIZE = AVATAR_SIZE_MAP.md;

/** Height of a placeholder text bar. */
export const BAR_HEIGHT = 12;

/**
 * A single placeholder rectangle.
 * Height is a fixed constant by default, so pass in both width and height to
 * get a square.
 */
export function Block({
  width,
  height = BAR_HEIGHT,
  radius,
}: {
  width: number | `${number}%`;
  height?: number;
  radius?: number;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        { width, height, borderRadius: radius ?? height / 2 },
        theme.atoms.box.raised.bg,
      ]}
    />
  );
}
