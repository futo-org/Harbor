import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useRef, useState } from 'react';
import { Image, type LayoutChangeEvent, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { CropZoom, type CropZoomRefType } from 'react-native-zoom-toolkit';
import { Button } from '@/src/common/components/primitives/Button';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import { toast } from '@/src/common/components/toast/useToast';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { CropOverlay } from './CropOverlay';

const MAX_CROP_WIDTH = 720;
const WEB_SHEET_HEIGHT = 560;

export type ImageCropSource = { uri: string; width: number; height: number };

export function ImageCropSheet({
  open,
  source,
  aspectRatio,
  round = false,
  onClose,
  onCrop,
}: {
  open: boolean;
  source: ImageCropSource | null;
  aspectRatio: number;
  // Only the frame is round: the result keeps the frame's rectangle
  round?: boolean;
  onClose: () => void;
  onCrop: (uri: string) => void;
}) {
  const styles = useStyles();
  const cropRef = useRef<CropZoomRefType>(null);
  const [areaSize, setAreaSize] = useState({ width: 0, height: 0 });
  const [cropping, setCropping] = useState(false);

  const cropWidth = Math.min(
    areaSize.width - 2 * Spacing.lg,
    (areaSize.height - 2 * Spacing.lg) * aspectRatio,
    MAX_CROP_WIDTH,
  );
  const cropSize = { width: cropWidth, height: cropWidth / aspectRatio };

  const crop = async () => {
    const result = cropRef.current?.crop();
    if (!source || !result) return;

    setCropping(true);

    try {
      const rendered = await ImageManipulator.manipulate(source.uri)
        .crop(result.crop)
        .renderAsync();

      const saved = await rendered.saveAsync({
        format: SaveFormat.JPEG,
        // Full quality: the upload re-encodes it anyway, so a lossier crop only adds a second round of artifacts
        compress: 1,
      });

      onCrop(saved.uri);
    } catch (cause) {
      console.error('image crop failed', cause);
      toast.error('Could not crop the image.');
    } finally {
      setCropping(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      detents={[1]}
      height={WEB_SHEET_HEIGHT}
    >
      <Sheet.Header
        title="Crop image"
        onClose={onClose}
        right={
          <Button
            title={cropping ? 'Cropping...' : 'Done'}
            variant="primary"
            size="sm"
            disabled={cropping || cropWidth <= 0}
            onPress={crop}
          />
        }
      />
      <Sheet.Content scrollable={false} style={Atoms.p_0}>
        <GestureHandlerRootView style={Atoms.flex_1}>
          <View
            // Not on GestureHandlerRootView: its Android view manager ignores `overflow`
            style={styles.cropArea}
            onLayout={(event: LayoutChangeEvent) => {
              const { width, height } = event.nativeEvent.layout;
              setAreaSize({ width, height });
            }}
          >
            {source && cropWidth > 0 && (
              <CropZoom
                ref={cropRef}
                cropSize={cropSize}
                resolution={{ width: source.width, height: source.height }}
                OverlayComponent={() => (
                  <CropOverlay
                    areaSize={areaSize}
                    cropSize={cropSize}
                    round={round}
                  />
                )}
              >
                <Image
                  source={{ uri: source.uri }}
                  style={[Atoms.w_full, Atoms.h_full]}
                  resizeMethod="scale"
                />
              </CropZoom>
            )}
          </View>
        </GestureHandlerRootView>
      </Sheet.Content>
    </Sheet>
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    cropArea: [
      Atoms.flex_1,
      // CropZoom draws the zoomed image and its gesture area past its bounds, over the header
      Atoms.overflow_hidden,
      { backgroundColor: theme.colors.dark },
    ],
  }),
);
