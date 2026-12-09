import { useVideoPlayer, type VideoContentFit, VideoView } from 'expo-video';
import { useRef } from 'react';
import {
  type StyleProp,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { Atoms } from '@/src/common/theme/tokens';
import { useAutoplay } from './hooks/useAutoplay';

/** Muted, looping video without controls, like an animated image. */
export function LoopingVideo({
  uri,
  contentFit,
  style,
}: {
  uri: string;
  contentFit: VideoContentFit;
  style?: StyleProp<ViewStyle>;
}) {
  const ref = useRef<ViewInstance>(null);
  const player = useVideoPlayer(uri, (player) => {
    player.loop = true;
    player.muted = true;
  });
  useAutoplay(player, ref);

  return (
    // Lets presses through to the tile around it.
    <View ref={ref} pointerEvents="none" style={style}>
      <VideoView
        player={player}
        nativeControls={false}
        playsInline
        contentFit={contentFit}
        style={[Atoms.w_full, Atoms.h_full]}
      />
    </View>
  );
}
