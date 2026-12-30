// The barrel pulls in native uniffi init at import time — expose just what
// the hook needs.
jest.mock('@polycentric/react-native-sdk', () => ({
  RemoteIdentityDeletionError: class RemoteIdentityDeletionError extends Error {
    identityUnknown: boolean;

    constructor(server: string, identityUnknown: boolean) {
      super(server);
      this.identityUnknown = identityUnknown;
    }
  },
  ServerAlreadyAddedError: class ServerAlreadyAddedError extends Error {},
}));

const mockClient = {
  seedServers: ['https://default.example'],
};
const mockActor = {
  identity: 'me',
  identityMutator: {
    addServer: jest.fn(async () => undefined),
    removeServer: jest.fn(async () => undefined),
  },
};
let mockIdentity: { servers?: string[] } | null = null;
let mockIdentityKey: string | null = 'me';

jest.mock('@/src/common/lib/polycentric-hooks/PolycentricProvider', () => ({
  DEFAULT_SEED_SERVERS: ['https://seed-a.example', 'https://seed-b.example'],
  useCurrentIdentity: () => ({
    identity: mockIdentity,
    identityKey: mockIdentityKey,
  }),
}));
jest.mock('@/src/common/lib/polycentric-hooks/context', () => ({
  usePolycentric: () => ({
    client: mockClient,
    actor: mockActor,
    requireActor: () => mockActor,
  }),
}));

jest.mock('@/src/common/query/hooks/useQuery', () => ({
  invalidateAllQueries: jest.fn(),
}));

const mockToast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
jest.mock('@/src/common/components/toast/useToast', () => ({
  useToast: () => mockToast,
}));

import {
  RemoteIdentityDeletionError,
  ServerAlreadyAddedError,
} from '@polycentric/react-native-sdk';
import * as React from 'react';
import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { invalidateAllQueries } from '@/src/common/query/hooks/useQuery';
import { useServerSettings } from './useServerSettings';

function renderHook(): { current: ReturnType<typeof useServerSettings> } {
  const result = { current: null as never };
  function Probe() {
    result.current = useServerSettings() as never;
    return null;
  }
  act(() => {
    TestRenderer.create(React.createElement(Probe));
  });
  return result;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockIdentity = null;
  mockIdentityKey = 'me';
});

describe('server list', () => {
  it('falls back to the seed servers when the identity has none', () => {
    const hook = renderHook();
    expect(hook.current.servers).toEqual(['https://default.example']);
  });

  it('uses the identity servers, even when explicitly empty', () => {
    mockIdentity = { servers: [] };
    const hook = renderHook();
    expect(hook.current.servers).toEqual([]);
    expect(hook.current.suggestedServers).toEqual([
      'https://seed-a.example',
      'https://seed-b.example',
    ]);
  });

  it('filters already-added servers out of the suggestions', () => {
    mockIdentity = { servers: ['https://seed-a.example'] };
    const hook = renderHook();
    expect(hook.current.suggestedServers).toEqual(['https://seed-b.example']);
  });
});

describe('addServer', () => {
  it('adds the server, refreshes queries, and reports success', async () => {
    const hook = renderHook();

    let added = false;
    await act(async () => {
      added = await hook.current.addServer('https://new.example');
    });

    expect(added).toBe(true);
    expect(mockActor.identityMutator.addServer).toHaveBeenCalledWith(
      'https://new.example',
    );
    expect(invalidateAllQueries).toHaveBeenCalledWith(mockClient);
    expect(mockToast.success).toHaveBeenCalledWith('Server added');
    expect(hook.current.addError).toBeNull();
  });

  it('does nothing for an empty url', async () => {
    const hook = renderHook();

    let added = true;
    await act(async () => {
      added = await hook.current.addServer('');
    });

    expect(added).toBe(false);
    expect(mockActor.identityMutator.addServer).not.toHaveBeenCalled();
  });

  it('ignores a second add while one is in flight', async () => {
    let finishFirst: () => void = () => {};
    mockActor.identityMutator.addServer.mockReturnValueOnce(
      new Promise<undefined>((resolve) => {
        finishFirst = () => resolve(undefined);
      }),
    );
    const hook = renderHook();

    let first: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      first = hook.current.addServer('https://slow.example');
    });
    expect(hook.current.isBusy).toBe(true);

    let second = true;
    await act(async () => {
      second = await hook.current.addServer('https://other.example');
    });
    expect(second).toBe(false);
    expect(mockActor.identityMutator.addServer).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishFirst();
      await first;
    });
    expect(hook.current.isBusy).toBe(false);
  });

  it('reports an already-added server without treating it as an error', async () => {
    mockActor.identityMutator.addServer.mockRejectedValueOnce(
      new ServerAlreadyAddedError('dup'),
    );
    const hook = renderHook();

    let added = true;
    await act(async () => {
      added = await hook.current.addServer('https://default.example');
    });

    expect(added).toBe(false);
    expect(mockToast.info).toHaveBeenCalledWith('Server already added');
    expect(hook.current.addError).toBeNull();
  });

  it('surfaces other failures via toast and addError', async () => {
    mockActor.identityMutator.addServer.mockRejectedValueOnce(
      new Error('offline'),
    );
    // Suppress the console error that we expect from cluttering the output
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const hook = renderHook();

    let added = true;
    await act(async () => {
      added = await hook.current.addServer('https://new.example');
    });

    expect(added).toBe(false);
    expect(mockToast.error).toHaveBeenCalledWith('Could not add server');
    expect(hook.current.addError?.message).toBe('offline');

    error.mockRestore();
  });

  it('clears a previous error on the next attempt', async () => {
    mockActor.identityMutator.addServer.mockRejectedValueOnce(
      new Error('offline'),
    );
    // Suppress the console error that we expect from cluttering the output
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const hook = renderHook();

    await act(async () => {
      await hook.current.addServer('https://new.example');
    });
    expect(hook.current.addError).not.toBeNull();

    await act(async () => {
      await hook.current.addServer('https://new.example');
    });
    expect(hook.current.addError).toBeNull();

    error.mockRestore();
  });
});

describe('removing a server', () => {
  const SERVER = 'https://default.example';

  const failDeletion = (identityUnknown = false) =>
    mockActor.identityMutator.removeServer.mockRejectedValueOnce(
      new RemoteIdentityDeletionError(SERVER, identityUnknown),
    );

  // Requests the removal, then confirms it.
  const requestAndConfirm = async () => {
    const hook = renderHook();

    await act(async () => {
      hook.current.requestRemoval(SERVER);
    });
    await act(async () => {
      await hook.current.confirmRemoval();
    });

    return hook;
  };

  // Suppress the console error that we expect from cluttering the output
  const silenceConsoleError = () =>
    jest.spyOn(console, 'error').mockImplementation(() => {});

  it('waits for confirmation before removing', async () => {
    const hook = renderHook();

    await act(async () => {
      hook.current.requestRemoval(SERVER);
    });

    expect(hook.current.removal).toEqual({
      server: SERVER,
      deletionFailed: false,
    });
    expect(mockActor.identityMutator.removeServer).not.toHaveBeenCalled();
  });

  it('removes nothing when the confirmation is cancelled', async () => {
    const hook = renderHook();

    await act(async () => {
      hook.current.requestRemoval(SERVER);
    });
    await act(async () => {
      hook.current.cancelRemoval();
    });

    expect(hook.current.removal).toBeNull();
    expect(mockActor.identityMutator.removeServer).not.toHaveBeenCalled();
  });

  it('removes the server once confirmed', async () => {
    const hook = await requestAndConfirm();

    expect(mockActor.identityMutator.removeServer).toHaveBeenCalledWith(
      SERVER,
      { skipRemoteDeletion: false },
    );
    expect(hook.current.removal).toBeNull();
    expect(invalidateAllQueries).toHaveBeenCalledWith(mockClient);
    expect(mockToast.success).toHaveBeenCalledWith('Server removed');
  });

  describe('when the server fails to delete the identity', () => {
    it('holds the removal without a toast', async () => {
      failDeletion();
      const error = silenceConsoleError();
      const hook = await requestAndConfirm();

      expect(hook.current.removal).toEqual({
        server: SERVER,
        deletionFailed: true,
      });
      expect(mockToast.success).not.toHaveBeenCalled();
      expect(mockToast.error).not.toHaveBeenCalled();
      expect(hook.current.isBusy).toBe(false);

      error.mockRestore();
    });

    it('keeps the server on cancel', async () => {
      failDeletion();
      const error = silenceConsoleError();
      const hook = await requestAndConfirm();

      await act(async () => {
        hook.current.cancelRemoval();
      });

      expect(hook.current.removal).toBeNull();
      expect(mockActor.identityMutator.removeServer).toHaveBeenCalledTimes(1);

      error.mockRestore();
    });

    it('deletes again on retry', async () => {
      failDeletion();
      const error = silenceConsoleError();
      const hook = await requestAndConfirm();

      await act(async () => {
        await hook.current.confirmRemoval();
      });

      expect(mockActor.identityMutator.removeServer).toHaveBeenLastCalledWith(
        SERVER,
        { skipRemoteDeletion: false },
      );
      expect(hook.current.removal).toBeNull();
      expect(mockToast.success).toHaveBeenCalledWith('Server removed');

      error.mockRestore();
    });

    it('skips the deletion on remove anyway', async () => {
      failDeletion();
      const error = silenceConsoleError();
      const hook = await requestAndConfirm();

      await act(async () => {
        await hook.current.removeAnyway();
      });

      expect(mockActor.identityMutator.removeServer).toHaveBeenLastCalledWith(
        SERVER,
        { skipRemoteDeletion: true },
      );
      expect(hook.current.removal).toBeNull();
      expect(mockToast.success).toHaveBeenCalledWith('Server removed');

      error.mockRestore();
    });
  });

  describe('when a retry finds the identity unknown to the server', () => {
    const confirmThenRetry = async (firstFailureUnknown: boolean) => {
      failDeletion(firstFailureUnknown);
      failDeletion(true);
      const error = silenceConsoleError();
      const hook = await requestAndConfirm();

      await act(async () => {
        await hook.current.confirmRemoval();
      });

      error.mockRestore();
      return hook;
    };

    it('removes the server when the first request went unanswered', async () => {
      const hook = await confirmThenRetry(false);

      expect(mockActor.identityMutator.removeServer).toHaveBeenLastCalledWith(
        SERVER,
        { skipRemoteDeletion: true },
      );
      expect(hook.current.removal).toBeNull();
      expect(mockToast.success).toHaveBeenCalledWith('Server removed');
    });

    it('keeps asking when the server never knew the identity', async () => {
      const hook = await confirmThenRetry(true);

      expect(mockActor.identityMutator.removeServer).toHaveBeenCalledTimes(2);
      expect(hook.current.removal).toEqual({
        server: SERVER,
        deletionFailed: true,
      });
      expect(mockToast.success).not.toHaveBeenCalled();
    });
  });

  it('surfaces other failures via toast', async () => {
    mockActor.identityMutator.removeServer.mockRejectedValueOnce(
      new Error('offline'),
    );
    const error = silenceConsoleError();
    const hook = await requestAndConfirm();

    expect(mockToast.error).toHaveBeenCalledWith('offline');
    expect(hook.current.removal).toBeNull();
    expect(hook.current.isBusy).toBe(false);

    error.mockRestore();
  });
});
