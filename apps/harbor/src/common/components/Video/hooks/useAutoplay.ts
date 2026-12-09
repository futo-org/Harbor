import { useIsFocused } from 'expo-router';
import type { VideoPlayer } from 'expo-video';
import { type RefObject, useEffect } from 'react';
import type { ViewInstance } from 'react-native';
import { useOnScreen } from './useOnScreen';

type Playable = Pick<VideoPlayer, 'play' | 'pause'>;

// Players that are on screen, oldest first. Only the first one plays.
const onScreenPlayers: Playable[] = [];

function playFirst() {
  onScreenPlayers.forEach((player, index) => {
    if (index === 0) player.play();
    else player.pause();
  });
}

/**
 * Plays the video shown in `ref` while it is on screen, one video at a time:
 * the one that has been on screen the longest.
 */
export function useAutoplay(
  player: Playable,
  ref: RefObject<ViewInstance | null>,
) {
  const [focused, onScreen] = [useIsFocused(), useOnScreen(ref)];

  // In an effect: on web `play` does nothing before the video element exists.
  useEffect(() => {
    if (!focused || !onScreen) return;
    onScreenPlayers.push(player);
    playFirst();
    return () => {
      onScreenPlayers.splice(onScreenPlayers.indexOf(player), 1);
      player.pause();
      playFirst();
    };
  }, [player, focused, onScreen]);
}
