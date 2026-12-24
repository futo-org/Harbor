import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
import { Tooltip } from '@/src/common/components/Tooltip';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';

const HEIGHT = 24;
const ICON_SIZE = 12;
const RADIUS = Atoms.rounded_sm.borderRadius;

// A plain object: the tooltip's web trigger can't take a style array.
const POSITION = {
  ...Atoms.absolute,
  left: Spacing.sm,
  bottom: Spacing.sm,
} as const;

const LEFT = { borderTopLeftRadius: RADIUS, borderBottomLeftRadius: RADIUS };
const RIGHT = { borderTopRightRadius: RADIUS, borderBottomRightRadius: RADIUS };

/**
 * "GIF" tag in the corner of an animated image. With a play state it is
 * joined to a pause/play button, and pressing either toggles.
 */
export function GifBadge({
  isPlaying,
  onToggle,
}: {
  isPlaying?: boolean;
  onToggle?: () => void;
}) {
  if (isPlaying === undefined) {
    return (
      <View pointerEvents="none" style={POSITION}>
        <Segment style={[LEFT, RIGHT]}>
          <Label />
        </Segment>
      </View>
    );
  }

  const action = isPlaying ? 'Pause' : 'Play';
  return (
    <Tooltip text={action} containerStyle={POSITION}>
      <Pressable
        accessibilityLabel={`${action} GIF`}
        onPress={(e) => {
          // Stop the tile and the card around it from also firing.
          e.stopPropagation?.();
          onToggle?.();
        }}
        style={[Atoms.flex_row, { gap: StyleSheet.hairlineWidth }]}
      >
        <Segment style={LEFT}>
          <Icon
            name={isPlaying ? 'pause' : 'play'}
            size={ICON_SIZE}
            color="light"
          />
        </Segment>
        <Segment style={RIGHT}>
          <Label />
        </Segment>
      </Pressable>
    </Tooltip>
  );
}

function Label() {
  return (
    <Text variant="small" color="light" fontWeight="bold">
      GIF
    </Text>
  );
}

function Segment({
  style,
  children,
}: {
  style: ViewStyle | ViewStyle[];
  children: ReactNode;
}) {
  const { theme } = useTheme();

  return (
    <View
      style={[
        Atoms.justify_center,
        Atoms.px_sm,
        theme.atoms.media_control.bg_subtle,
        { height: HEIGHT },
        style,
      ]}
    >
      {children}
    </View>
  );
}
