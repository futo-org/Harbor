import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  type ComponentRef,
  type RefObject,
  useCallback,
  useRef,
  useState,
} from 'react';
import { Image, type LayoutChangeEvent, Platform, View } from 'react-native';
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
// Web: the zoom per pixel of mouse wheel scroll, as an exponent of e
const WHEEL_ZOOM_SPEED = 0.003;
// Web: the time constant of the mouse wheel zoom's ease-out, about a third of how long it takes to settle
const WHEEL_ZOOM_EASING_MS = 60;
// Web: the image zooms by the trackpad pinch's finger scale to this power
const PINCH_ZOOM_SPEED = 1;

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
  const attachWheelZoom = useWheelZoom(cropRef);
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
            ref={attachWheelZoom}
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

// CropZoom only handles touch and pointer gestures, so on web the mouse wheel and trackpad pinch zoom through its ref
function useWheelZoom(cropRef: RefObject<CropZoomRefType | null>) {
  return useCallback(
    (node: ComponentRef<typeof View> | null) => {
      if (Platform.OS !== 'web' || !node) return;

      const element = node as unknown as HTMLElement;

      const zoomAt = (scaleRatio: number, clientX: number, clientY: number) => {
        const cropZoom = cropRef.current;
        if (!cropZoom) return;

        const state = cropZoom.getState();
        // Clamped here, not only by setTransformState: past the limits the scale stays but the translation still moves toward the cursor
        const nextScale = Math.min(
          // 1 is CropZoom's default minScale
          Math.max(state.scale * scaleRatio, 1),
          state.maxScale,
        );
        const appliedRatio = nextScale / state.scale;
        if (appliedRatio === 1) return;

        const rect = element.getBoundingClientRect();
        // CropZoom centers the image, so translation is relative to the area's center
        const cursorX = clientX - rect.left - rect.width / 2;
        const cursorY = clientY - rect.top - rect.height / 2;

        cropZoom.setTransformState(
          {
            ...state,
            scale: nextScale,
            translateX: cursorX - (cursorX - state.translateX) * appliedRatio,
            translateY: cursorY - (cursorY - state.translateY) * appliedRatio,
          },
          // No CropZoom animation: each event would restart it from the barely moved state, so the zoom would only land after the last event.
          // The mouse wheel eases through easeWheelZoom instead.
          false,
        );
      };

      const zoomOnWheel = (event: WheelEvent) => {
        // Also stops the browser zooming the page on trackpad pinch
        event.preventDefault();

        const deltaY =
          // Firefox on Windows and Linux counts mouse wheel steps in lines, 3 per step, where other browsers send 100px
          event.deltaMode === WheelEvent.DOM_DELTA_LINE
            ? (event.deltaY * 100) / 3
            : event.deltaY;

        if (event.ctrlKey) {
          // Chrome and Firefox send trackpad pinch as ctrlKey wheel events with deltaY = -100 * ln(finger scale)
          zoomAt(
            Math.exp((-deltaY / 100) * PINCH_ZOOM_SPEED),
            event.clientX,
            event.clientY,
          );
        } else {
          pendingWheelZoom -= deltaY * WHEEL_ZOOM_SPEED;
          wheelClientX = event.clientX;
          wheelClientY = event.clientY;

          if (wheelFrame === null) {
            lastWheelFrameTime = performance.now();
            wheelFrame = requestAnimationFrame(easeWheelZoom);
          }
        }
      };

      // Mouse wheel zoom still to apply, as the natural log of its scale ratio
      let pendingWheelZoom = 0;
      let wheelClientX = 0;
      let wheelClientY = 0;
      let wheelFrame: number | null = null;
      let lastWheelFrameTime = 0;

      // Ease-out: each frame applies a share of the pending zoom, based on the time since the last frame
      const easeWheelZoom = (time: number) => {
        const elapsed = Math.max(0, time - lastWheelFrameTime);

        lastWheelFrameTime = time;

        const step =
          Math.abs(pendingWheelZoom) < 0.001
            ? pendingWheelZoom
            : pendingWheelZoom *
              (1 - Math.exp(-elapsed / WHEEL_ZOOM_EASING_MS));

        pendingWheelZoom -= step;
        zoomAt(Math.exp(step), wheelClientX, wheelClientY);
        wheelFrame =
          pendingWheelZoom === 0 ? null : requestAnimationFrame(easeWheelZoom);
      };

      // Safari sends trackpad pinch as gesture events instead, with the finger scale since the gesture started
      let lastGestureScale = 1;

      const startGesture = (event: Event) => {
        // Stops Safari zooming the page
        event.preventDefault();
        lastGestureScale = 1;
      };

      const zoomOnGesture = (event: Event) => {
        event.preventDefault();

        const { scale, clientX, clientY } = event as Event & {
          scale: number;
          clientX: number;
          clientY: number;
        };

        zoomAt(
          (scale / lastGestureScale) ** PINCH_ZOOM_SPEED,
          clientX,
          clientY,
        );
        lastGestureScale = scale;
      };

      element.addEventListener('wheel', zoomOnWheel, { passive: false });
      element.addEventListener('gesturestart', startGesture);
      element.addEventListener('gesturechange', zoomOnGesture);

      return () => {
        if (wheelFrame !== null) cancelAnimationFrame(wheelFrame);

        element.removeEventListener('wheel', zoomOnWheel);
        element.removeEventListener('gesturestart', startGesture);
        element.removeEventListener('gesturechange', zoomOnGesture);
      };
    },
    [cropRef],
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    cropArea: [
      Atoms.flex_1,
      // CropZoom draws the zoomed image and its gesture area past its bounds, over the header
      Atoms.overflow_hidden,
      Atoms.cursor_grab,
      { backgroundColor: theme.colors.dark },
    ],
  }),
);
