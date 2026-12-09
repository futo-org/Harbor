import { renderHook } from '@testing-library/react-native';
import { useAutoplay } from './useAutoplay';

jest.mock('expo-router', () => ({ useIsFocused: () => true }));

// The ref stands in for whether the view is on screen.
jest.mock('./useOnScreen', () => ({
  useOnScreen: (ref: { current: boolean }) => ref.current,
}));

async function render(onScreen: boolean) {
  const player = { playing: false, play: jest.fn(), pause: jest.fn() };
  player.play.mockImplementation(() => {
    player.playing = true;
  });
  player.pause.mockImplementation(() => {
    player.playing = false;
  });
  const hook = await renderHook(
    (props: { onScreen: boolean }) =>
      useAutoplay(player, { current: props.onScreen } as never),
    { initialProps: { onScreen } },
  );
  return { player, ...hook };
}

it('plays one video at a time, the one on screen the longest', async () => {
  const first = await render(true);
  const second = await render(true);
  const offScreen = await render(false);

  expect(first.player.playing).toBe(true);
  expect(second.player.playing).toBe(false);
  expect(offScreen.player.playing).toBe(false);

  // The next one takes over when the playing one leaves the screen.
  await first.rerender({ onScreen: false });
  expect(first.player.playing).toBe(false);
  expect(second.player.playing).toBe(true);

  await second.unmount();
  await offScreen.rerender({ onScreen: true });
  expect(offScreen.player.playing).toBe(true);
});
