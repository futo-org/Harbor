import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/src/common/theme/provider';

type Size = { width: number; height: number };

// Dims the crop area around the crop frame, which CropZoom centers in it
export function CropOverlay({
  areaSize,
  cropSize,
  round,
}: {
  areaSize: Size;
  cropSize: Size;
  round: boolean;
}) {
  const { theme } = useTheme();
  const frameLeft = (areaSize.width - cropSize.width) / 2;
  const frameTop = (areaSize.height - cropSize.height) / 2;
  const radiusX = cropSize.width / 2;
  const radiusY = cropSize.height / 2;

  const framePath = round
    ? `M ${frameLeft} ${frameTop + radiusY} a ${radiusX} ${radiusY} 0 1 0 ${cropSize.width} 0 a ${radiusX} ${radiusY} 0 1 0 ${-cropSize.width} 0 Z`
    : `M ${frameLeft} ${frameTop} h ${cropSize.width} v ${cropSize.height} h ${-cropSize.width} Z`;

  return (
    <View
      // Sized here, not with Svg's width and height: Svg truncates those to whole dp, which shifts the frame off the image
      style={areaSize}
    >
      <Svg width="100%" height="100%">
        <Path
          d={[
            `M 0 0 h ${areaSize.width} v ${areaSize.height} h ${-areaSize.width} Z`,
            framePath,
          ].join(' ')}
          fill={theme.colors.backdrop.modal}
          // Leaves the second shape, the crop frame, unfilled
          fillRule="evenodd"
        />
        <Path
          d={framePath}
          fill="none"
          stroke={theme.colors.light}
          strokeWidth={1}
        />
      </Svg>
    </View>
  );
}
