import { act, renderHook } from '@testing-library/react-native';
import { useExtensionTab } from './useExtensionTab';

const mockDismissTo = jest.fn();
let mockPathname = '/anywhere/browser-extension/panel';
jest.mock('expo-router', () => ({
  router: { dismissTo: (path: string) => mockDismissTo(path) },
  usePathname: () => mockPathname,
}));
jest.mock('@/src/common/constants/routes', () => ({
  Routes: {
    tabs: {
      anywhere: {
        browserExtension: { panel: '/anywhere/browser-extension/panel' },
      },
    },
  },
}));
jest.mock('@/src/common/util/platform', () => ({ isWeb: true }));

const EXTENSION_ORIGIN = 'chrome-extension://abcdef';

/** The extension's page, which frames the app. */
const extension = { postMessage: jest.fn() };
type Listener = (event: Partial<MessageEvent>) => void;
let listeners: Listener[] = [];
const realWindow = { ...window };

beforeEach(() => {
  mockPathname = '/anywhere/browser-extension/panel';
  mockDismissTo.mockClear();
  listeners = [];
  Object.assign(window, {
    parent: extension,
    addEventListener: (_: string, listener: Listener) =>
      listeners.push(listener),
    removeEventListener: (_: string, listener: Listener) => {
      listeners = listeners.filter((l) => l !== listener);
    },
  });
});

afterAll(() => {
  Object.assign(window, realWindow);
});

async function receive(data: unknown) {
  await act(async () => {
    for (const listener of listeners) {
      listener({
        data,
        source: extension as unknown as MessageEventSource,
        origin: EXTENSION_ORIGIN,
      });
    }
  });
}

const pageMessage = (url: string) => ({
  type: 'harbor-browser-extension:url',
  url,
  title: 'A page',
});
const pendingMessage = { type: 'harbor-browser-extension:pending' };

describe('useExtensionTab', () => {
  it('reports a page awaiting approval, and drops the previous tab', async () => {
    const { result } = await renderHook(() => useExtensionTab());

    await receive(pageMessage('https://example.com/a'));
    expect(result.current.tab?.url).toBe('https://example.com/a');

    await receive(pendingMessage);
    expect(result.current).toEqual({ isPending: true });
  });

  it('reports the page once it is approved', async () => {
    const { result } = await renderHook(() => useExtensionTab());

    await receive(pendingMessage);
    await receive(pageMessage('https://example.com/a'));

    expect(result.current.isPending).toBeUndefined();
    expect(result.current.tab?.url).toBe('https://example.com/a');
  });

  it('dismisses a thread opened from a page when the tab moves to one awaiting approval', async () => {
    const { rerender } = await renderHook(() => useExtensionTab());
    await receive(pageMessage('https://example.com/a'));
    mockPathname = '/anywhere/thread';
    await rerender({});

    await receive(pendingMessage);

    expect(mockDismissTo).toHaveBeenCalledWith(
      '/anywhere/browser-extension/panel',
    );
  });
});
