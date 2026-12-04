import { PortalHost } from '@rn-primitives/portal';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/src/common/components/Icon';
import { NavDots } from '@/src/common/components/ImageViewer/components/NavDots';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { blobUrls } from '@/src/common/lib/polycentric-hooks/media';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { ThemeOverride } from '@/src/common/theme/provider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { hasPointerHover, isWeb } from '@/src/common/util/platform';
import { ImagePane } from './components/ImagePane';
import { ImageViewerBackdrop } from './components/ImageViewerBackdrop';
import { ImageViewerMenu } from './components/ImageViewerMenu';
import { NavArrow } from './components/NavArrow';
import { useImageViewerGestures } from './hooks/useImageViewerGestures';
import {
  type ImageViewerInput,
  resolveImageSources,
} from './resolveImageSources';

const MENU_PORTAL_HOST = 'image-viewer-menu';

/**
 * Full-screen viewer for any `ImageSet`s (post attachments, avatars,
 * ...). Tap the backdrop or
 * the back button to dismiss; pinch in or swipe up/down to close;
 * swipe left/right, use left/right arrows or keyboard arrows to navigate
 * between images when there's more than one.
 */
export function ImageViewer({
  images,
  initialIndex,
  onClose,
  onIndexChange,
}: {
  images: ImageViewerInput[];
  initialIndex: number;
  onClose: () => void;
  onIndexChange?: (index: number) => void;
}) {
  const polycentric = usePolycentric();
  const insets = useSafeAreaInsets();
  const styles = useStyles();

  const sources = useMemo(() => {
    return resolveImageSources(images, (digest) =>
      blobUrls(polycentric, digest),
    );
  }, [polycentric, images]);

  const [index, setIndex] = useState(initialIndex);
  const count = sources.length;
  const safeIndex = Math.min(index, count - 1);

  const { height, width } = useWindowDimensions();

  // Strip position
  const offsetX = useSharedValue(-initialIndex * width);

  // Snap offset to correct index if changed from the outside
  useEffect(() => {
    setIndex((prev) => {
      if (initialIndex === prev) return prev;

      offsetX.value = -initialIndex * width;
      return initialIndex;
    });
  }, [initialIndex, offsetX, width]);

  // Keep the strip position up-to-date
  // biome-ignore lint/correctness/useExhaustiveDependencies: only width/count changes should snap; safeIndex is read fresh
  useEffect(() => {
    offsetX.value = -Math.max(0, safeIndex) * width;
  }, [width, count]);

  const goTo = useCallback(
    (i: number) => {
      setIndex(i);
      offsetX.value = withTiming(-i * width, { duration: 200 });
    },
    [offsetX, width],
  );
  const goPrev = useCallback(
    () => goTo(Math.max(0, safeIndex - 1)),
    [goTo, safeIndex],
  );
  const goNext = useCallback(
    () => goTo(Math.min(count - 1, safeIndex + 1)),
    [goTo, safeIndex, count],
  );

  // Report arrow/keyboard navigation, skipping the mount-time index.
  const firstMount = useRef(true);

  useEffect(() => {
    if (firstMount.current) {
      firstMount.current = false;
      return;
    }

    onIndexChange?.(index);
  }, [index, onIndexChange]);

  // Web: Esc closes, arrow keys navigate.
  useEffect(() => {
    if (Platform.OS !== 'web') return;

    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
    };

    window.addEventListener('keydown', handler);

    return () => window.removeEventListener('keydown', handler);
  }, [onClose, goPrev, goNext]);

  const scale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const dismissY = useSharedValue(0);

  const aspectRatio = sources[safeIndex]?.aspectRatio ?? 1;

  // Detector's full-screen layout, for the backdrop-tap hit test.
  const containerSize = useSharedValue({ w: 0, h: 0 });

  const gesture = useImageViewerGestures({
    onClose,
    index,
    safeIndex,
    setIndex,
    count,
    width,
    height,
    aspectRatio,
    offsetX,
    scale,
    translateX,
    translateY,
    dismissY,
    containerSize,
  });

  const currentSource = sources[safeIndex];

  const hasPrev = safeIndex > 0;
  const hasNext = safeIndex < count - 1;

  // Rendered by the image-viewer routes (post images, profile photo),
  // declared with `orientation: 'all'`, so it rotates to landscape and
  // fills the screen while the rest of the app stays portrait. The route
  // provides the (transparent-modal) presentation; here we just fill it.
  return (
    <ThemeOverride scheme="dark">
      <GestureHandlerRootView style={Atoms.flex_1}>
        <ImageViewerBackdrop scale={scale} dismissY={dismissY} />
        <GestureDetector gesture={gesture} enableContextMenu>
          <View
            style={[Atoms.flex_1, Atoms.overflow_hidden]}
            onLayout={(e) => {
              containerSize.value = {
                w: e.nativeEvent.layout.width,
                h: e.nativeEvent.layout.height,
              };
            }}
          >
            {sources.map((source, i) => (
              <ImagePane
                // biome-ignore lint/suspicious/noArrayIndexKey: panes are positional slots in the strip and never reorder
                key={`${i}-${source?.uris[0]}`}
                source={source}
                paneX={i * width}
                isCurrent={i === safeIndex}
                offsetX={offsetX}
                scale={scale}
                translateX={translateX}
                translateY={translateY}
                dismissY={dismissY}
              />
            ))}
          </View>
        </GestureDetector>

        <Pressable
          onPress={onClose}
          accessibilityLabel="Back"
          hitSlop={12}
          style={[
            styles.control,
            Atoms.absolute,
            { top: insets.top, left: 16 },
          ]}
        >
          <Icon name="arrowBack" size={24} color="light" />
        </Pressable>

        {!isWeb &&
          // Saving needs the MIME type for the file extension, and plain-uri
          // sources (the identicon) have none
          currentSource?.mimeType && (
            <ImageViewerMenu
              source={currentSource}
              portalHost={MENU_PORTAL_HOST}
              style={[Atoms.absolute, { top: insets.top, right: 16 }]}
              triggerStyle={styles.control}
            />
          )}

        {/* No nav arrows where the primary input is touch: swiping is
          preferable then */}
        {hasPointerHover && (
          <>
            {hasPrev && <NavArrow side="left" onPress={goPrev} />}
            {hasNext && <NavArrow side="right" onPress={goNext} />}
          </>
        )}

        {count > 1 && (
          <View
            style={[
              Atoms.absolute,
              Atoms.items_center,
              { bottom: insets.bottom + Spacing.lg, left: 0, right: 0 },
            ]}
            pointerEvents="none"
          >
            <NavDots count={count} offset={offsetX} width={width} />
          </View>
        )}

        {!isWeb && <PortalHost name={MENU_PORTAL_HOST} />}
      </GestureHandlerRootView>
    </ThemeOverride>
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    control: [
      Atoms.items_center,
      Atoms.justify_center,
      Atoms.rounded_full,
      theme.atoms.media_control.bg,
      { width: 40, height: 40 },
    ],
  }),
);
