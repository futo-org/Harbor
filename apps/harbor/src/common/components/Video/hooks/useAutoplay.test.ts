import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useAutoplay } from './useAutoplay';

const addEventListener = jest.spyOn(AppState, 'addEventListener');
const appStateListener = (state: string) =>
  addEventListener.mock.calls[0]?.[1](state as never);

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

it('plays one video at a time and toggles on press', async () => {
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

  // Resumes after the OS paused it in the background.
  second.player.pause();
  appStateListener('active');
  expect(second.player.playing).toBe(true);

  // Pressing the playing one pauses it, the next one takes over.
  await act(async () => second.result.current());
  expect(second.player.playing).toBe(false);
  expect(offScreen.player.playing).toBe(false);
  await first.rerender({ onScreen: true });
  expect(first.player.playing).toBe(true);

  // Pressing a paused one plays it instead.
  await act(async () => second.result.current());
  expect(second.player.playing).toBe(true);
  expect(first.player.playing).toBe(false);

  // As does pressing one that is waiting for its turn.
  await act(async () => first.result.current());
  expect(first.player.playing).toBe(true);
  expect(second.player.playing).toBe(false);
  await first.unmount();

  await second.unmount();
  await offScreen.rerender({ onScreen: true });
  expect(offScreen.player.playing).toBe(true);
});
