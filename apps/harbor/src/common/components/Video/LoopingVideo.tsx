import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer, type VideoContentFit, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  type StyleProp,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Icon from '@/src/common/components/Icon';
import { Image } from '@/src/common/components/Image/Image';
import { useFallbackUri } from '@/src/common/components/Image/useFallbackUri';
import { LongPressable } from '@/src/common/components/primitives/LongPressable';
import { useInsideScreenshot } from '@/src/common/lib/useInsideScreenshot';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { GifBadge } from './GifBadge';
import { useAutoplay } from './hooks/useAutoplay';

const PLAY_BUTTON_SIZE = 56;
const PLAY_ICON_SIZE = PLAY_BUTTON_SIZE / 2;
// The glyph's box is centred but its triangle sits left of it.
const PLAY_ICON_NUDGE = PLAY_ICON_SIZE / 12;

/**
 * Muted, looping video without controls, like an animated image. Pressing it
 * pauses or plays it. Falls through to the next URL when one fails to load,
 * and shows the still image when the video has no duration.
 */
export function LoopingVideo({
  uris,
  stillUris,
  contentFit,
  style,
  videoStyle,
  onLongPress,
}: {
  uris: string[];
  stillUris: string[];
  contentFit: VideoContentFit;
  style: PressableProps['style'];
  videoStyle: StyleProp<ViewStyle>;
  onLongPress: (() => void) | undefined;
}) {
  const styles = useStyles();
  const { insideScreenshot } = useInsideScreenshot();
  const [hasNoDuration, setHasNoDuration] = useState(false);

  // No playing video in screenshots: Android renders it into a SurfaceView,
  // which can't be captured, so they show its still image
  if (insideScreenshot || hasNoDuration) {
    return (
      // Disabled Pressable: `style` may be a function of the press state
      <Pressable disabled style={style}>
        <View style={videoStyle}>
          <Image uris={stillUris} contentFit={contentFit} style={styles.fill} />
          {!hasNoDuration && (
            <View pointerEvents="none" style={styles.centered}>
              <PlayButton />
            </View>
          )}
          <GifBadge isPlaying={hasNoDuration ? undefined : false} />
        </View>
      </Pressable>
    );
  }

  return (
    <LiveVideo
      uris={uris}
      contentFit={contentFit}
      style={style}
      videoStyle={videoStyle}
      onLongPress={onLongPress}
      onNoDuration={() => setHasNoDuration(true)}
    />
  );
}

function LiveVideo({
  uris,
  contentFit,
  style,
  videoStyle,
  onLongPress,
  onNoDuration,
}: {
  uris: string[];
  contentFit: VideoContentFit;
  style: PressableProps['style'];
  videoStyle: StyleProp<ViewStyle>;
  onLongPress: (() => void) | undefined;
  onNoDuration: () => void;
}) {
  const { theme } = useTheme();
  const ref = useRef<ViewInstance>(null);
  const { uri, onError } = useFallbackUri(uris);
  const player = useVideoPlayer(uri ?? null, (player) => {
    player.muted = true;
  });
  const toggle = useAutoplay(player, ref);

  useEventListener(player, 'statusChange', ({ status }) => {
    if (uri && status === 'error') onError(uri);
    if (status !== 'readyToPlay') return;

    // Looped without a duration, a video restarts endlessly and freezes the browser
    if (Number.isFinite(player.duration) && player.duration > 0) {
      player.loop = true;
    } else {
      onNoDuration();
    }
  });

  // Android's player retries for seconds before it reports a missing file.
  useEffect(() => {
    if (!uri) return;

    const abort = new AbortController();

    fetch(uri, { method: 'HEAD', signal: abort.signal })
      .then((response) => {
        if (!response.ok) onError(uri);
      })
      .catch(() => {});

    return () => abort.abort();
  }, [uri, onError]);

  const { isPlaying } = useEvent(player, 'playingChange', {
    isPlaying: player.playing,
  });
  const { status } = useEvent(player, 'statusChange', {
    status: player.status,
  });

  return (
    <LongPressable
      accessibilityLabel={isPlaying ? 'Pause GIF' : 'Play GIF'}
      onPress={(e) => {
        // Stop the card around it from also firing.
        e.stopPropagation?.();
        toggle();
      }}
      onLongPress={onLongPress}
      delayShrink
      style={style}
    >
      <View ref={ref} style={videoStyle}>
        <View pointerEvents="none" style={[Atoms.w_full, Atoms.h_full]}>
          <VideoView
            player={player}
            nativeControls={false}
            playsInline
            contentFit={contentFit}
            style={[Atoms.w_full, Atoms.h_full]}
          />
        </View>
        <View
          style={[
            Atoms.absolute,
            Atoms.inset_0,
            Atoms.items_center,
            Atoms.justify_center,
          ]}
        >
          {status === 'loading' ? (
            <ActivityIndicator size="large" color={theme.colors.light} />
          ) : (
            !isPlaying && <PlayButton />
          )}
        </View>
        <GifBadge isPlaying={isPlaying} onToggle={toggle} />
      </View>
    </LongPressable>
  );
}

function PlayButton() {
  const { theme } = useTheme();

  return (
    <View
      style={[
        Atoms.items_center,
        Atoms.justify_center,
        Atoms.rounded_full,
        theme.atoms.media_control.bg,
        { width: PLAY_BUTTON_SIZE, height: PLAY_BUTTON_SIZE },
      ]}
    >
      <Icon
        name="play"
        size={PLAY_ICON_SIZE}
        color="light"
        style={{ transform: [{ translateX: PLAY_ICON_NUDGE }] }}
      />
    </View>
  );
}

const useStyles = createThemedStyles((_theme, define) =>
  define({
    fill: [Atoms.w_full, Atoms.h_full],
    centered: [
      Atoms.absolute,
      Atoms.inset_0,
      Atoms.items_center,
      Atoms.justify_center,
    ],
  }),
);
