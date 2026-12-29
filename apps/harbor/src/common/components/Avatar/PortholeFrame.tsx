import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

/** Border thickness as a fraction of the frame's diameter. */
const BORDER_RATIO = 0.13;

// Drawn on a 100x100 viewBox, so these are percentages of the diameter.
const CENTER = 50;
const BORDER = BORDER_RATIO * 100;
const BORDER_MIDDLE = CENTER - BORDER / 2;
const RIVET_RADIUS = 3.2;

const RIVETS = Array.from({ length: 8 }, (_, index) => {
  const angle = (index * Math.PI) / 4;
  return {
    cx: CENTER + BORDER_MIDDLE * Math.cos(angle),
    cy: CENTER + BORDER_MIDDLE * Math.sin(angle),
  };
});

/**
 * How far to inset content in a frame of `size` logical pixels. Tucks it
 * slightly under the border, so that no gap shows between them.
 */
export function portholeInset(size: number): number {
  return size * (BORDER_RATIO - 0.01);
}

/**
 * A ship's porthole: a thick, round metal border with eight rivets. Fills its
 * parent, which should be square, and leaves the middle open.
 */
export function PortholeFrame() {
  // SVG ids need to be document-global on web, so keep them unique per instance.
  const gradientId = `porthole-${useId()}`;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" fill="none">
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#d9dcdf" />
            <Stop offset="0.5" stopColor="#a3a8ad" />
            <Stop offset="1" stopColor="#7b8187" />
          </LinearGradient>
        </Defs>
        <Circle
          cx={CENTER}
          cy={CENTER}
          r={BORDER_MIDDLE}
          stroke={`url(#${gradientId})`}
          strokeWidth={BORDER}
        />
        {/* Outer and inner edges */}
        <Circle
          cx={CENTER}
          cy={CENTER}
          r={CENTER - 0.75}
          stroke="#6b7177"
          strokeWidth={1.5}
        />
        <Circle
          cx={CENTER}
          cy={CENTER}
          r={CENTER - BORDER + 0.75}
          stroke="#555b61"
          strokeWidth={1.5}
        />
        {RIVETS.map(({ cx, cy }) => (
          <Circle
            key={`${cx},${cy}`}
            cx={cx}
            cy={cy}
            r={RIVET_RADIUS}
            fill="#f4f5f6"
            stroke="#5f656b"
            strokeWidth={1.2}
          />
        ))}
      </Svg>
    </View>
  );
}
