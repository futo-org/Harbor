import { Image, type ImageProps } from 'expo-image';
import {
  Pressable,
  type PressableProps,
  useWindowDimensions,
  View,
  type ViewProps,
} from 'react-native';
import { useInsideScreenshot } from '@/src/common/lib/useInsideScreenshot';
import { usePendingScreenshotImage } from '@/src/common/lib/usePendingScreenshotImage';
import { useWebHover } from '@/src/common/lib/useWebHover';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { Atoms } from '@/src/common/theme/tokens';
import { PortholeFrame, portholeInset } from './PortholeFrame';

export type AvatarSizePreset = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'massive';

export const AVATAR_SIZE_MAP: Record<AvatarSizePreset, number> = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 56,
  xl: 96,
  massive: 170,
};

export function resolveAvatarSize(size: AvatarSizePreset | number): number {
  return typeof size === 'number' ? size : AVATAR_SIZE_MAP[size];
}

type AvatarSizeRequest = {
  /** The size in device pixels that the Avatar will be displayed. */
  displayPixels: number;

  /**
   * Minimum size in device pixels that should be accepted here in variant
   * selection.
   */
  minPixels: number;
};

/**
 * Derive device pixel sizes from the logical pixel size requested.
 */
export function useAvatarSizeRequest(
  /** Logical pixel size. */
  size: AvatarSizePreset | number,

  /** Value from 0 to 1 that reduces the minimum size. */
  slack: number = 0,
): AvatarSizeRequest {
  const { scale } = useWindowDimensions();
  const scaled = resolveAvatarSize(size) * scale;

  const displayPixels = Math.ceil(scaled);
  const minPixels = Math.ceil(scaled * (1 - slack));

  return { displayPixels, minPixels };
}

interface AvatarProps
  extends Omit<ImageProps, 'source'>,
    // Set by `<Link asChild>`, making the pressable avatar an anchor.
    Pick<PressableProps, 'href' | 'role'> {
  source?: ImageProps['source'];
  /**
   * Forces the image to clear + reload when it changes — set this when an
   * Avatar lives in a recycled list row (FlashList) so a reused cell never
   * flashes the previous identity's avatar. Defaults to the source URI.
   */
  recyclingKey?: string;
  size?: AvatarSizePreset | number;
  /**
   * False while `onError` moves on to another source: a screenshot keeps
   * waiting for it.
   */
  isLastSource?: boolean;
  containerProps?: ViewProps;
  onPress?: () => void;
}

/** Pull a stable string URI out of an Image source for recycling. */
function sourceUri(source: ImageProps['source']): string | undefined {
  if (typeof source === 'string') return source;
  if (source && typeof source === 'object' && 'uri' in source) {
    return typeof source.uri === 'string' ? source.uri : undefined;
  }
  return undefined;
}

export function Avatar({
  source,
  recyclingKey,
  size: sizeProp = 'md',
  isLastSource = true,
  containerProps,
  onPress,
  href,
  role,
  // Also set by `<Link asChild>`. Kept off the image: the Pressable's own
  // click handling calls the link's `onPress`.
  onClick: _,
  ...imageProps
}: AvatarProps) {
  const styles = useStyles();
  const { hovered, onHoverIn, onHoverOut } = useWebHover();
  const { style: imageStyle, ...restImageProps } = imageProps;
  const label = imageProps.accessibilityLabel ?? imageProps.alt;
  const { insideScreenshot } = useInsideScreenshot();
  const { settleImage } = usePendingScreenshotImage(sourceUri(source));

  const size = resolveAvatarSize(sizeProp);

  const circleStyle = [
    styles.circle,
    { width: size, height: size },
    containerProps?.style,
  ];

  const image = (
    <>
      <View style={[styles.opening, { margin: portholeInset(size) }]}>
        <Image
          cachePolicy="memory-disk"
          // Fades in rather than popping when it lands a frame after the row.
          // Not in screenshots, which would catch it mid-fade
          transition={insideScreenshot ? 0 : 150}
          preferHighDynamicRange
          {...restImageProps}
          source={source}
          recyclingKey={recyclingKey ?? sourceUri(source)}
          onDisplay={settleImage}
          onError={(event) => {
            restImageProps.onError?.(event);
            if (isLastSource) settleImage();
          }}
          contentFit="cover"
          style={[styles.image, imageStyle]}
        />
      </View>
      <PortholeFrame />
    </>
  );

  if (!onPress) {
    return (
      <View
        accessibilityRole={label ? 'image' : undefined}
        accessibilityLabel={label}
        {...containerProps}
        style={circleStyle}
      >
        {image}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      role={role}
      {...containerProps}
      href={href}
      onPress={onPress}
      onHoverIn={onHoverIn}
      onHoverOut={onHoverOut}
      style={({ pressed }) => [
        circleStyle,
        pressed ? styles.pressed : hovered && styles.hovered,
      ]}
    >
      {image}
    </Pressable>
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    circle: [
      Atoms.overflow_hidden,
      Atoms.rounded_full,
      theme.atoms.box.secondary.bg,
    ],
    opening: [Atoms.flex_1, Atoms.overflow_hidden, Atoms.rounded_full],
    image: [Atoms.w_full, Atoms.h_full],
    pressed: Atoms.faded,
    hovered: Atoms.faded_subtle,
  }),
);
