import { useEvent } from 'expo';
import { useVideoPlayer, type VideoContentFit, VideoView } from 'expo-video';
import { useRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Icon from '@/src/common/components/Icon';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { useAutoplay } from './hooks/useAutoplay';

const PLAY_ICON_SIZE = 48;
const PAUSED_DIM = 0.2;

/**
 * Muted, looping video without controls, like an animated image. Pressing it
 * pauses or plays it.
 */
export function LoopingVideo({
  uri,
  contentFit,
  style,
}: {
  uri: string;
  contentFit: VideoContentFit;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const ref = useRef<ViewInstance>(null);
  const player = useVideoPlayer(uri, (player) => {
    player.loop = true;
    player.muted = true;
  });
  const toggle = useAutoplay(player, ref);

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
        {!isPlaying && (
          <View
            style={[
              Atoms.absolute,
              Atoms.inset_0,
              theme.atoms.backdrop.media,
              { opacity: PAUSED_DIM },
            ]}
          />
        )}
        {status === 'loading' ? (
          <ActivityIndicator size="large" color={theme.colors.light} />
        ) : (
          !isPlaying && <Icon name="play" size={PLAY_ICON_SIZE} color="light" />
        )}
      </Pressable>
    </View>
  );
}
