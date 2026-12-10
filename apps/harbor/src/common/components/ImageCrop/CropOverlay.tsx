import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useTheme } from '@/src/common/theme/provider';

type Size = { width: number; height: number };

// Dims the crop area around the crop frame, which CropZoom centers in it
export function CropOverlay({
  areaSize,
  cropSize,
}: {
  areaSize: Size;
  cropSize: Size;
}) {
  const { theme } = useTheme();
  const frameLeft = (areaSize.width - cropSize.width) / 2;
  const frameTop = (areaSize.height - cropSize.height) / 2;

  return (
    <View
      // Sized here, not with Svg's width and height: Svg truncates those to whole dp, which shifts the frame off the image
      style={areaSize}
    >
      <Svg width="100%" height="100%">
        <Path
          d={[
            `M 0 0 h ${areaSize.width} v ${areaSize.height} h ${-areaSize.width} Z`,
            `M ${frameLeft} ${frameTop} h ${cropSize.width} v ${cropSize.height} h ${-cropSize.width} Z`,
          ].join(' ')}
          fill={theme.colors.backdrop.modal}
          // Leaves the second rectangle, the crop frame, unfilled
          fillRule="evenodd"
        />
        <Rect
          x={frameLeft}
          y={frameTop}
          width={cropSize.width}
          height={cropSize.height}
          fill="none"
          stroke={theme.colors.light}
          strokeWidth={1}
        />
      </Svg>
    </View>
  );
}
