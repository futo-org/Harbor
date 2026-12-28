import type { PolycentricCoreLike } from '@polycentric/js-wasm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Proto from '../proto/v2';
import { PolycentricClient } from './polycentric-client';
import type { KeyPair } from './types';

const lastSeen = Proto.EventKey.create({
  collection: 5,
  identity: 'alice',
  signedBy: { keyType: Proto.KeyType.ED25519, key: new Uint8Array([1, 2]) },
  sequence: 7n,
});

const keyPair: KeyPair = {
  keyType: Proto.KeyType.ED25519,
  privateKey: { keyType: Proto.KeyType.ED25519, key: new Uint8Array(32) },
  publicKey: { keyType: Proto.KeyType.ED25519, key: new Uint8Array(32) },
};

/**
 * An actor whose core only knows how to acknowledge, over two servers.
 * The identity lists no servers, so it falls back to the client's seeds.
 */
function makeActor(
  acknowledgeNotifications: (
    server: string,
    request: ArrayBuffer,
  ) => Promise<void>,
) {
  const core = {
    registerMinter: vi.fn(),
    setApplicationId: vi.fn(),
    setApplicationVersion: vi.fn(),
    resolveIdentity: vi.fn(() => undefined),
    acknowledgeNotifications: vi.fn(acknowledgeNotifications),
  } satisfies Partial<PolycentricCoreLike> as any;
  const client = new PolycentricClient({
    core,
    storageDriver: {} as any,
    filestoreDriver: {} as any,
    seedServers: ['http://a', 'http://b'],
  });
  const actor = client.createActor('alice', keyPair);
  return { actor, core };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PolycentricActor.acknowledgeNotifications', () => {
  it('sends the last seen key to every configured server', async () => {
    const { actor, core } = makeActor(async () => {});

    await actor.acknowledgeNotifications(lastSeen);

    const calls = core.acknowledgeNotifications.mock.calls as [
      string,
      ArrayBuffer,
      unknown,
    ][];
    expect(calls.map(([server]) => server)).toEqual(['http://a', 'http://b']);
    for (const [, request, login] of calls) {
      expect(login).toBe(actor.login);
      const decoded = Proto.AcknowledgeNotificationsRequest.fromBinary(
        new Uint8Array(request),
      );
      expect(decoded.lastSeen).toEqual(lastSeen);
    }
  });

  it('logs a failing server and still resolves', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { actor, core } = makeActor(async (server) => {
      if (server === 'http://a') throw new Error('down');
    });

    await expect(
      actor.acknowledgeNotifications(lastSeen),
    ).resolves.toBeUndefined();

    expect(core.acknowledgeNotifications).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][1]).toBeInstanceOf(Error);
  });

  it('does nothing without servers', async () => {
    const { actor, core } = makeActor(async () => {});
    actor.servers = [];

    await actor.acknowledgeNotifications(lastSeen);

    expect(core.acknowledgeNotifications).not.toHaveBeenCalled();
  });
});
