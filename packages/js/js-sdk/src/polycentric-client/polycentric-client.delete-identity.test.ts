import type { PolycentricCoreLike } from '@polycentric/js-wasm';
import { describe, expect, it, vi } from 'vitest';
import { StorageHandle } from '../data-store/storage-handle';
import { RemoteIdentityDeletionError } from '../errors';
import {
  MemoryFileStoreDriver,
  MemoryStorageDriver,
} from '../memory-storage/memory-storage';
import type { EventRow } from '../platform-interfaces/event-repository';
import * as Proto from '../proto/v2';
import { PolycentricClient } from './polycentric-client';

const IDENTITY = 'ab'.repeat(32);
const OTHER = 'cd'.repeat(32);
const PENDING = '00'.repeat(32);
const SERVERS = ['https://a.example', 'https://b.example'];

const publicKey = Proto.PublicKey.create({
  keyType: Proto.KeyType.ED25519,
  key: new Uint8Array(32).fill(1),
});
const privateKey = new Uint8Array(32).fill(2);

function makeRow(owner: string): EventRow {
  return {
    owner,
    eventKey: {
      collection: 1,
      identity: owner,
      signedBy: publicKey,
      sequence: 1n,
    },
    eventBytes: new Uint8Array([1]),
    eventSignature: new Uint8Array([2]),
    contentStatus: 'absent',
  };
}

async function makeClient(opts?: { pendingSignup?: boolean }) {
  const storageDriver = new MemoryStorageDriver();
  const filestoreDriver = new MemoryFileStoreDriver();
  const eventRepository = storageDriver.createEventRepository();
  const loginRepository = storageDriver.createLoginRepository();

  // Inserted first so that it is listed before the live logins.
  if (opts?.pendingSignup) {
    await loginRepository.putLogin(
      PENDING,
      Proto.KeyType.ED25519,
      publicKey.key,
      privateKey,
      'pendingSignup',
    );
  }

  for (const identity of [IDENTITY, OTHER]) {
    await loginRepository.putLogin(
      identity,
      Proto.KeyType.ED25519,
      publicKey.key,
      privateKey,
      'liveRotationKey',
    );
    await eventRepository.insert(makeRow(identity));
    await filestoreDriver.put(`blobs/${identity}/1_aa`, new Uint8Array([3]));
  }
  await filestoreDriver.put('1_aa', new Uint8Array([3]));

  const client = new PolycentricClient({
    core: {
      registerMinter: vi.fn(),
      setApplicationId: vi.fn(),
      setApplicationVersion: vi.fn(),
      unregisterMinter: vi.fn(),
      resolveIdentity: vi.fn(() => undefined),
      copyEvents: vi.fn(),
      copyContents: vi.fn(),
      deleteIdentity: vi.fn(async () => undefined),
      resolveIdentityChain: vi.fn(
        () =>
          Proto.ListEventsResponse.toBinary(Proto.ListEventsResponse.create())
            .buffer as ArrayBuffer,
      ),
      setDevicePushSubscriptions: vi.fn(async () => {}),
    } satisfies Partial<PolycentricCoreLike> as any,
    storageDriver,
    filestoreDriver,
    seedServers: SERVERS,
  });
  (client as any).storageHandle = new StorageHandle({
    eventRepository,
    loginRepository,
  });
  await client.loginAs({ identity: IDENTITY, publicKey });
  const actor = client.currentActor;
  if (!actor) throw new Error('Login did not set an actor');

  return { client, actor, storageDriver, loginRepository, filestoreDriver };
}

describe('deleteLocalIdentity', () => {
  it('erases only that identity', async () => {
    const { client, filestoreDriver } = await makeClient();

    await client.deleteLocalIdentity(IDENTITY);

    expect(await client.storage.logins.listLogins(IDENTITY)).toEqual([]);
    expect(await client.storage.events.getAll(IDENTITY)).toEqual([]);
    expect(await filestoreDriver.list(`blobs/${IDENTITY}`)).toBeNull();
    expect(await filestoreDriver.has('1_aa')).toBe(false);

    expect(await client.storage.logins.listLogins(OTHER)).toHaveLength(1);
    expect(await client.storage.events.getAll(OTHER)).toHaveLength(1);
    expect(await filestoreDriver.has(`blobs/${OTHER}/1_aa`)).toBe(true);
  });

  it('falls back to another live login when present', async () => {
    const { client, storageDriver } = await makeClient({ pendingSignup: true });

    await client.deleteLocalIdentity(IDENTITY);

    expect(await storageDriver.getActiveLogin()).toMatchObject({
      identity: OTHER,
      publicKey,
    });
  });

  it('logs out when no other live login remains', async () => {
    const { client, storageDriver, loginRepository } = await makeClient({
      pendingSignup: true,
    });
    await loginRepository.changeLoginStatus(
      OTHER,
      Proto.KeyType.ED25519,
      publicKey.key,
      'revoked',
    );

    await client.deleteLocalIdentity(IDENTITY);

    expect(await storageDriver.getActiveLogin()).toBeNull();
  });

  it('can run again after it already finished', async () => {
    const { client } = await makeClient();

    await client.deleteLocalIdentity(IDENTITY);
    await expect(client.deleteLocalIdentity(IDENTITY)).resolves.toBeUndefined();
  });
});

describe('deleteRemoteIdentity', () => {
  it('asks each server and keeps going past a failure', async () => {
    const { client, actor } = await makeClient();
    const request = client.core.deleteIdentity as ReturnType<typeof vi.fn>;
    request.mockImplementation(async (server: string) => {
      if (server === SERVERS[1]) throw new Error('offline');
    });
    // Suppress the console error that we expect from cluttering the output
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const results = await actor.deleteRemoteIdentity();

    expect(request.mock.calls).toEqual(
      SERVERS.map((server) => [server, actor.login]),
    );
    expect(results).toEqual([
      { server: SERVERS[0], deleted: true },
      { server: SERVERS[1], deleted: false, error: expect.any(Error) },
    ]);

    error.mockRestore();
  });

  it('counts a server that no longer knows the identity as deleted', async () => {
    const { client, actor } = await makeClient();
    const request = client.core.deleteIdentity as ReturnType<typeof vi.fn>;
    request.mockRejectedValueOnce(
      Object.assign(new Error('unauthenticated'), { tag: 'Unauthenticated' }),
    );

    expect(await actor.deleteRemoteIdentity()).toEqual(
      SERVERS.map((server) => ({ server, deleted: true })),
    );
  });

  it('includes servers the identity listed in the past', async () => {
    const { client, actor } = await makeClient();
    const identityBundle = (urls: string[]) =>
      Proto.EventBundle.create({
        serializedContent: {
          contentBytes: Proto.Content.toBinary(
            Proto.Content.create({
              contentBody: {
                oneofKind: 'identity',
                identity: Proto.Identity.create({ servers: { urls } }),
              },
            }),
          ),
        },
      });
    vi.spyOn(client, 'resolveIdentityChain').mockReturnValue([
      identityBundle(['https://old.example', SERVERS[0]!]),
      identityBundle(SERVERS),
    ]);

    expect(actor.identityServerHistory()).toEqual([
      ...SERVERS,
      'https://old.example',
    ]);

    const results = await actor.deleteRemoteIdentity();
    expect(results.map((result) => result.server)).toEqual([
      ...SERVERS,
      'https://old.example',
    ]);
  });
});

describe('removeServer', () => {
  async function makeMutator() {
    const { client, actor } = await makeClient();
    const signedEvent = Proto.SignedEvent.create();
    vi.spyOn(client.identityManager, 'resolveIdentity').mockReturnValue({
      servers: SERVERS,
    } as any);
    const publish = vi
      .spyOn(actor.identityMutator, 'publishUpdate')
      .mockResolvedValue({ identityKey: IDENTITY, signedEvent });
    const request = client.core.deleteIdentity as ReturnType<typeof vi.fn>;

    return { actor, signedEvent, publish, request };
  }

  it('deletes the identity from only the removed server', async () => {
    const { actor, signedEvent, publish, request } = await makeMutator();

    const result = await actor.identityMutator.removeServer(SERVERS[1]!);

    expect(result).toBe(signedEvent);
    expect(publish).toHaveBeenCalledWith({ servers: [SERVERS[0]] });
    expect(request.mock.calls).toEqual([[SERVERS[1], actor.login]]);
    expect(request.mock.invocationCallOrder[0]!).toBeLessThan(
      publish.mock.invocationCallOrder[0]!,
    );
  });

  it('keeps the server when the deletion fails', async () => {
    const { actor, publish, request } = await makeMutator();
    const cause = new Error('offline');
    request.mockRejectedValueOnce(cause);

    const error = await actor.identityMutator
      .removeServer(SERVERS[1]!)
      .catch((e) => e);

    expect(error).toBeInstanceOf(RemoteIdentityDeletionError);
    expect(error).toMatchObject({
      server: SERVERS[1],
      identityUnknown: false,
      originalError: cause,
    });
    expect(publish).not.toHaveBeenCalled();
  });

  it('reports a server that does not recognise the identity', async () => {
    const { actor, publish, request } = await makeMutator();
    request.mockRejectedValueOnce(
      Object.assign(new Error('unauthenticated'), { tag: 'Unauthenticated' }),
    );

    const error = await actor.identityMutator
      .removeServer(SERVERS[1]!)
      .catch((e) => e);

    expect(error).toMatchObject({ identityUnknown: true });
    expect(publish).not.toHaveBeenCalled();
  });

  it('removes the server without deleting when asked to skip', async () => {
    const { actor, signedEvent, publish, request } = await makeMutator();

    const result = await actor.identityMutator.removeServer(SERVERS[1]!, {
      skipRemoteDeletion: true,
    });

    expect(result).toBe(signedEvent);
    expect(publish).toHaveBeenCalledWith({ servers: [SERVERS[0]] });
    expect(request).not.toHaveBeenCalled();
  });

  it('deletes nothing when the server is not listed', async () => {
    const { actor, publish, request } = await makeMutator();

    await expect(
      actor.identityMutator.removeServer('https://unknown.example'),
    ).rejects.toThrow('Server not found');

    expect(publish).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});

describe('clearDevicePushSubscriptions', () => {
  it('sends an empty subscription list for the target to each server', async () => {
    const { client, actor } = await makeClient();
    const send = client.core.setDevicePushSubscriptions as ReturnType<
      typeof vi.fn
    >;
    send.mockRejectedValueOnce(new Error('offline'));
    // Suppress the console error that we expect from cluttering the output
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    await actor.clearDevicePushSubscriptions(SERVERS, {
      service: 'expo',
      token: 'token',
    });

    expect(send.mock.calls.map(([server]) => server)).toEqual(SERVERS);
    const request = Proto.SetDevicePushSubscriptionsRequest.fromBinary(
      new Uint8Array(send.mock.calls[1]![1]),
    );
    expect(request.pushTarget).toEqual({ service: 'expo', token: 'token' });
    expect(request.subscriptions).toEqual([]);

    error.mockRestore();
  });
});
