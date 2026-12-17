import type { v2 } from '@polycentric/react-native-sdk';
import { memo, useMemo } from 'react';
import {
  type ImageStyle,
  Pressable,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';
import { Image } from '@/src/common/components/Image/Image';
import {
  type ResolvedImageSource,
  resolveImageSources,
} from '@/src/common/components/ImageViewer/resolveImageSources';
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
import { Atoms } from '@/src/common/theme/tokens';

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
 * Tapping a tile calls `onOpenImage` with its index.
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

  if (sources.length === 0) return null;

  // Single image: render at its natural aspect, clamped so a super-tall
  // or super-wide upload doesn't blow out the card.
  if (sources.length === 1) {
    return (
      <Pressable
        // unstable_pressDelay={300}
        onPress={(e) => {
          e.stopPropagation?.();
          onOpenImage(0);
        }}
        style={({ pressed }) => [
          Atoms.w_full,
          Atoms.rounded_md,
          Atoms.mt_sm,
          pressed && Atoms.faded_subtle,
        ]}
      >
        <TileMedia
          source={sources[0]}
          contentFit="contain"
          style={[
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
      </Pressable>
    );
  }

  return (
    <View
      style={[
        Atoms.w_full,
        Atoms.flex_row,
        Atoms.rounded_md,
        Atoms.overflow_hidden,
        Atoms.mt_sm,
        theme.atoms.box.raised.bg,
        { aspectRatio: GRID_ASPECT, gap: GRID_GAP },
      ]}
    >
      {sources.length === 2 ? (
        <>
          <GridTile source={sources[0]} index={0} onOpen={onOpenImage} />
          <GridTile source={sources[1]} index={1} onOpen={onOpenImage} />
        </>
      ) : sources.length === 3 ? (
        <>
          <GridTile source={sources[0]} index={0} onOpen={onOpenImage} />
          <View style={[Atoms.flex_1, Atoms.flex_col, { gap: GRID_GAP }]}>
            <GridTile source={sources[1]} index={1} onOpen={onOpenImage} />
            <GridTile source={sources[2]} index={2} onOpen={onOpenImage} />
          </View>
        </>
      ) : (
        <>
          <View style={[Atoms.flex_1, Atoms.flex_col, { gap: GRID_GAP }]}>
            <GridTile source={sources[0]} index={0} onOpen={onOpenImage} />
            <GridTile source={sources[2]} index={2} onOpen={onOpenImage} />
          </View>
          <View style={[Atoms.flex_1, Atoms.flex_col, { gap: GRID_GAP }]}>
            <GridTile source={sources[1]} index={1} onOpen={onOpenImage} />
            <GridTile source={sources[3]} index={3} onOpen={onOpenImage} />
          </View>
        </>
      )}
    </View>
  );
});

function GridTile({
  source,
  index,
  onOpen,
}: {
  source: TileSource | null;
  index: number;
  onOpen: (index: number) => void;
}) {
  const { theme } = useTheme();

  return (
    <Pressable
      onPress={(e) => {
        // Stop the outer card press from also firing.
        e.stopPropagation?.();
        onOpen(index);
      }}
      style={({ pressed }) => [Atoms.flex_1, pressed && Atoms.faded_subtle]}
    >
      <TileMedia
        source={source}
        contentFit="cover"
        style={[Atoms.w_full, Atoms.h_full, theme.atoms.box.raised.bg]}
      />
    </Pressable>
  );
}

/** The tile's video when it has one, its image otherwise. */
function TileMedia({
  source,
  contentFit,
  style,
}: {
  source: TileSource | null | undefined;
  contentFit: 'contain' | 'cover';
  style: StyleProp<ViewStyle>;
}) {
  const media = source?.videoUris ? (
    <LoopingVideo
      uris={source.videoUris}
      stillUris={source.uris}
      contentFit={contentFit}
      style={style}
    />
  ) : (
    <Image
      uris={source?.uris ?? []}
      contentFit={contentFit}
      style={style as StyleProp<ImageStyle>}
    />
  );
  return (
    <>
      {media}
      {/* A video shows its own, with its play state. */}
      {source?.mimeType === 'image/gif' && !source.videoUris && <GifBadge />}
    </>
  );
}
