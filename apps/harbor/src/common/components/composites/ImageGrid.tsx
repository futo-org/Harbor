import type { v2 } from '@polycentric/react-native-sdk';
import { memo, useMemo } from 'react';
import {
  type ImageStyle,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';
import { useActionMenuSheetStore } from '@/src/common/components/ActionMenu/ActionMenuSheet';
import { Image } from '@/src/common/components/Image/Image';
import {
  type ResolvedImageSource,
  resolveImageSources,
} from '@/src/common/components/ImageViewer/resolveImageSources';
import { saveImage } from '@/src/common/components/ImageViewer/saveImage';
import { shareImage } from '@/src/common/components/ImageViewer/shareImage';
import { LongPressable } from '@/src/common/components/primitives/LongPressable';
import { GifBadge } from '@/src/common/components/Video/GifBadge';
import { LoopingVideo } from '@/src/common/components/Video/LoopingVideo';
import {
  MAX_ASPECT_RATIO,
  MIN_ASPECT_RATIO,
} from '@/src/common/lib/images/attachmentLayout';
import { MAX_ATTACHMENTS } from '@/src/common/lib/images/useImageAttachments';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { blobUrls } from '@/src/common/lib/polycentric-hooks/media';
import { useInsideScreenshot } from '@/src/common/lib/useInsideScreenshot';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, BorderRadius } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';

type TileSource = ResolvedImageSource & { videoUris?: string[] };

/** Target pixel size we want for displayed attachments. */
const IMAGE_TARGET = 512;
/** Aspect ratio of the whole grid when there are 2+ images. */
const GRID_ASPECT = 16 / 9;
/** Pixel gutter between grid tiles. */
const GRID_GAP = 2;

/**
 * Image grid for attached images (posts, claims). Twitter-style layouts for
 * 1-4 images; extras are dropped (matches the composer's `MAX_ATTACHMENTS`).
 * Tapping a tile calls `onOpenImage` with its index; long-pressing one on
 * native opens a Share/Save menu.
 */
export const ImageGrid = memo(function ImageGrid({
  images,
  videos,
  onOpenImage,
}: {
  images: v2.ImageSet[];
  /** Video to play in place of the image at the same index. */
  videos?: (v2.Video | undefined)[];
  onOpenImage: (index: number) => void;
}) {
  const { theme } = useTheme();
  const polycentric = usePolycentric();
  const { insideScreenshot } = useInsideScreenshot();
  const capped = useMemo(() => images.slice(0, MAX_ATTACHMENTS), [images]);
  const sources = useMemo(
    () =>
      resolveImageSources(
        // Animated images: the video's still thumbnail, not a frame of the GIF
        insideScreenshot
          ? capped.map((image, index) => {
              const thumbnails = videos?.[index]?.thumbnails;
              return thumbnails?.images.length ? thumbnails : image;
            })
          : capped,
        (digest) => blobUrls(polycentric, digest),
        IMAGE_TARGET,
      ).map((source, index): TileSource | null => {
        const video = videos?.[index];
        const digest = video?.blob?.digest;
        if (!source || !digest) return source;

        return {
          ...source,
          videoUris: blobUrls(polycentric, digest),
          // Sized like an image, by the video's own dimensions if it has them.
          aspectRatio:
            video.width && video.height
              ? video.width / video.height
              : source.aspectRatio,
        };
      }),
    [polycentric, capped, videos, insideScreenshot],
  );
  const openActionMenuSheet = useActionMenuSheetStore((s) => s.openFor);

  // No long-press menu on web: the browser's own context menu saves images
  const onLongPressImage = isWeb
    ? undefined
    : (index: number) => {
        const image = capped[index];
        if (!image) return;

        // Share and Save use the viewer's full-size variant, not the tile's
        const [source] = resolveImageSources([image], (digest) =>
          blobUrls(polycentric, digest),
        );
        if (!source) return;

        openActionMenuSheet([
          {
            label: 'Share image',
            icon: 'share',
            onPress: () => void shareImage(source),
          },
          {
            label: 'Save image',
            icon: 'download',
            onPress: () => void saveImage(source),
          },
        ]);
      };

  if (sources.length === 0) return null;

  // Single image: render at its natural aspect, clamped so a super-tall
  // or super-wide upload doesn't blow out the card.
  if (sources.length === 1) {
    return (
      <PressableMedia
        source={sources[0]}
        contentFit="contain"
        // unstable_pressDelay={300}
        onPress={() => onOpenImage(0)}
        onLongPress={onLongPressImage && (() => onLongPressImage(0))}
        style={({ pressed }) => [
          Atoms.w_full,
          Atoms.rounded_md,
          Atoms.mt_sm,
          pressed && Atoms.faded_subtle,
        ]}
        mediaStyle={[
          Atoms.w_full,
          Atoms.rounded_md,
          {
            aspectRatio: Math.min(
              MAX_ASPECT_RATIO,
              Math.max(sources[0]?.aspectRatio ?? 1, MIN_ASPECT_RATIO),
            ),
          },
          theme.atoms.box.raised.bg,
        ]}
      />
    );
  }

  return (
    <View
      style={[
        Atoms.w_full,
        Atoms.flex_row,
        Atoms.mt_sm,
        { aspectRatio: GRID_ASPECT, gap: GRID_GAP },
      ]}
    >
      {sources.length === 2 ? (
        <>
          <GridTile
            source={sources[0]}
            index={0}
            roundedCorners={{ topLeft: true, bottomLeft: true }}
            onOpen={onOpenImage}
            onLongPress={onLongPressImage}
          />
          <GridTile
            source={sources[1]}
            index={1}
            roundedCorners={{ topRight: true, bottomRight: true }}
            onOpen={onOpenImage}
            onLongPress={onLongPressImage}
          />
        </>
      ) : sources.length === 3 ? (
        <>
          <GridTile
            source={sources[0]}
            index={0}
            roundedCorners={{ topLeft: true, bottomLeft: true }}
            onOpen={onOpenImage}
            onLongPress={onLongPressImage}
          />
          <View style={[Atoms.flex_1, Atoms.flex_col, { gap: GRID_GAP }]}>
            <GridTile
              source={sources[1]}
              index={1}
              roundedCorners={{ topRight: true }}
              onOpen={onOpenImage}
              onLongPress={onLongPressImage}
            />
            <GridTile
              source={sources[2]}
              index={2}
              roundedCorners={{ bottomRight: true }}
              onOpen={onOpenImage}
              onLongPress={onLongPressImage}
            />
          </View>
        </>
      ) : (
        <>
          <View style={[Atoms.flex_1, Atoms.flex_col, { gap: GRID_GAP }]}>
            <GridTile
              source={sources[0]}
              index={0}
              roundedCorners={{ topLeft: true }}
              onOpen={onOpenImage}
              onLongPress={onLongPressImage}
            />
            <GridTile
              source={sources[2]}
              index={2}
              roundedCorners={{ bottomLeft: true }}
              onOpen={onOpenImage}
              onLongPress={onLongPressImage}
            />
          </View>
          <View style={[Atoms.flex_1, Atoms.flex_col, { gap: GRID_GAP }]}>
            <GridTile
              source={sources[1]}
              index={1}
              roundedCorners={{ topRight: true }}
              onOpen={onOpenImage}
              onLongPress={onLongPressImage}
            />
            <GridTile
              source={sources[3]}
              index={3}
              roundedCorners={{ bottomRight: true }}
              onOpen={onOpenImage}
              onLongPress={onLongPressImage}
            />
          </View>
        </>
      )}
    </View>
  );
});

function GridTile({
  source,
  index,
  roundedCorners,
  onOpen,
  onLongPress,
}: {
  source: TileSource | null;
  index: number;
  roundedCorners: {
    topLeft?: boolean;
    topRight?: boolean;
    bottomLeft?: boolean;
    bottomRight?: boolean;
  };
  onOpen: (index: number) => void;
  onLongPress: ((index: number) => void) | undefined;
}) {
  const { theme } = useTheme();

  return (
    <PressableMedia
      source={source}
      contentFit="cover"
      onPress={() => onOpen(index)}
      onLongPress={onLongPress && (() => onLongPress(index))}
      style={({ pressed }) => [
        Atoms.flex_1,
        Atoms.overflow_hidden,
        {
          borderTopLeftRadius: roundedCorners.topLeft ? BorderRadius.md : 0,
          borderTopRightRadius: roundedCorners.topRight ? BorderRadius.md : 0,
          borderBottomLeftRadius: roundedCorners.bottomLeft
            ? BorderRadius.md
            : 0,
          borderBottomRightRadius: roundedCorners.bottomRight
            ? BorderRadius.md
            : 0,
        },
        pressed && Atoms.faded_subtle,
      ]}
      mediaStyle={[Atoms.w_full, Atoms.h_full, theme.atoms.box.raised.bg]}
    />
  );
}

/** The tile's video when it has one, its image otherwise. */
function PressableMedia({
  source,
  contentFit,
  onPress,
  onLongPress,
  style,
  mediaStyle,
}: {
  source: TileSource | null | undefined;
  contentFit: 'contain' | 'cover';
  onPress: () => void;
  onLongPress: (() => void) | undefined;
  style: (state: { pressed: boolean }) => StyleProp<ViewStyle>;
  mediaStyle: StyleProp<ViewStyle>;
}) {
  // No onPress for a video: tapping it plays or pauses it instead of opening the viewer
  if (source?.videoUris) {
    return (
      <LoopingVideo
        uris={source.videoUris}
        stillUris={source.uris}
        contentFit={contentFit}
        onLongPress={onLongPress}
        style={style}
        videoStyle={mediaStyle}
      />
    );
  }

  return (
    <LongPressable
      onPress={(e) => {
        // Stop the outer card press from also firing.
        e.stopPropagation?.();
        onPress();
      }}
      onLongPress={onLongPress}
      style={style}
    >
      <Image
        uris={source?.uris ?? []}
        contentFit={contentFit}
        style={mediaStyle as StyleProp<ImageStyle>}
      />
      {source?.mimeType === 'image/gif' && <GifBadge />}
    </LongPressable>
  );
}
