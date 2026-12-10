import { useIsFocused } from 'expo-router';
import type { VideoPlayer } from 'expo-video';
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, type ViewInstance } from 'react-native';
import { useOnScreen } from './useOnScreen';

type Playable = Pick<VideoPlayer, 'play' | 'pause' | 'playing'>;

// Players that may play, the playing one first.
const queue: Playable[] = [];

function playFirst() {
  queue.forEach((player, index) => {
    if (index === 0) player.play();
    else player.pause();
  });
}

// The OS pauses playback in the background, so resume on return.
AppState.addEventListener('change', (state) => {
  if (state === 'active') playFirst();
});

/**
 * Plays the video shown in `ref` while it is on screen, one video at a time.
 * Returns a function to pause it, or to play it instead of the current one.
 */
export function useAutoplay(
  player: Playable,
  ref: RefObject<ViewInstance | null>,
) {
  const [focused, onScreen] = [useIsFocused(), useOnScreen(ref)];
  const [paused, setPaused] = useState(false);
  // Set when resumed by the user: it then plays ahead of the others.
  const first = useRef(false);

  // In an effect: on web `play` does nothing before the video element exists.
  useEffect(() => {
    if (!focused || !onScreen || paused) return;
    if (first.current) queue.unshift(player);
    else queue.push(player);
    first.current = false;
    playFirst();
    return () => {
      queue.splice(queue.indexOf(player), 1);
      player.pause();
      playFirst();
    };
  }, [player, focused, onScreen, paused]);

  return useCallback(() => {
    if (player.playing) {
      setPaused(true);
    } else if (queue.includes(player)) {
      // Waiting for its turn: take it.
      queue.splice(queue.indexOf(player), 1);
      queue.unshift(player);
      playFirst();
    } else {
      first.current = true;
      setPaused(false);
    }
  }, [player]);
}
