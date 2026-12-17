import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer, type VideoContentFit, VideoView } from 'expo-video';
import { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Icon from '@/src/common/components/Icon';
import { Image } from '@/src/common/components/Image/Image';
import { useFallbackUri } from '@/src/common/components/Image/useFallbackUri';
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
 * pauses or plays it. Falls through to the next URL when one fails to load.
 */
export function LoopingVideo({
  uris,
  stillUris,
  contentFit,
  style,
}: {
  uris: string[];
  stillUris: string[];
  contentFit: VideoContentFit;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const { insideScreenshot } = useInsideScreenshot();

  // No playing video in screenshots: Android renders it into a SurfaceView,
  // which can't be captured, so they show its still image
  if (insideScreenshot) {
    return (
      <View style={style}>
        <Image uris={stillUris} contentFit={contentFit} style={styles.fill} />
        <View pointerEvents="none" style={styles.centered}>
          <PlayButton />
        </View>
        <GifBadge isPlaying={false} />
      </View>
    );
  }

  return <LiveVideo uris={uris} contentFit={contentFit} style={style} />;
}

function LiveVideo({
  uris,
  contentFit,
  style,
}: {
  uris: string[];
  contentFit: VideoContentFit;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const ref = useRef<ViewInstance>(null);
  const { uri, onError } = useFallbackUri(uris);
  const player = useVideoPlayer(uri ?? null, (player) => {
    player.loop = true;
    player.muted = true;
  });
  const toggle = useAutoplay(player, ref);

  useEventListener(player, 'statusChange', ({ status }) => {
    if (uri && status === 'error') onError(uri);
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
    <View ref={ref} style={style}>
      <View pointerEvents="none" style={[Atoms.w_full, Atoms.h_full]}>
        <VideoView
          player={player}
          nativeControls={false}
          playsInline
          contentFit={contentFit}
          style={[Atoms.w_full, Atoms.h_full]}
        />
      </View>
      <Pressable
        accessibilityLabel={isPlaying ? 'Pause GIF' : 'Play GIF'}
        onPress={(e) => {
          // Stop the tile and the card around it from also firing.
          e.stopPropagation?.();
          toggle();
        }}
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
      </Pressable>
      <GifBadge isPlaying={isPlaying} onToggle={toggle} />
    </View>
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
