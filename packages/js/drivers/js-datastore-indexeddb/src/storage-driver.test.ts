import {
  type EventRow,
  FileStore,
  MemoryFileStoreDriver,
  v2 as Proto,
} from '@polycentric/js-sdk';
import { beforeEach, describe, expect, it } from 'vitest';
import { IndexedDBDatabase } from './database';
import { DATABASE_VERSION } from './migrations';
import { IndexedDBStorageDriver } from './storage-driver';

const DB_NAME = 'storage-driver-test';

// Live identity
const IDENTITY = 'ab'.repeat(32);
// identity with no local logins
const OTHER = 'cd'.repeat(32);
// identity that is pending deletion
const PENDING = 'ef'.repeat(32);

const publicKey = Proto.PublicKey.create({
  keyType: Proto.KeyType.ED25519,
  key: new Uint8Array(32).fill(1),
});

const privateKey = new Uint8Array(32).fill(2);

function makeRow(owner: string, sequence: bigint): EventRow {
  return {
    owner,
    eventKey: { collection: 1, identity: owner, signedBy: publicKey, sequence },
    eventBytes: new Uint8Array([1]),
    eventSignature: new Uint8Array([2]),
    contentStatus: 'absent',
  };
}

describe('IndexedDBStorageDriver', () => {
  // Ensure the database is not present first
  beforeEach(async () => {
    await IndexedDBDatabase.deleteDatabase(DB_NAME);
  });

  describe('create', () => {
    it('migrates a new database to the current version', async () => {
      await IndexedDBStorageDriver.create(DB_NAME);

      const databases = await indexedDB.databases();
      const database = databases.find((db) => db.name === DB_NAME);
      expect(database?.version).toBe(DATABASE_VERSION);
    });
  });

  describe('setActiveLogin', () => {
    it('clears the active login', async () => {
      const driver = await IndexedDBStorageDriver.create(DB_NAME);
      await driver.setActiveLogin({ identity: IDENTITY, publicKey });

      await driver.setActiveLogin(null);

      expect(await driver.getActiveLogin()).toBeNull();
      await driver.setActiveLogin({ identity: OTHER, publicKey });
      expect((await driver.getActiveLogin())?.identity).toBe(OTHER);
    });
  });

  describe('sweep', () => {
    it('deletes only the events of owners that are not live', async () => {
      const driver = await IndexedDBStorageDriver.create(DB_NAME);
      const events = driver.createEventRepository();
      const logins = driver.createLoginRepository();

      // Add logins
      for (const [identity, status] of [
        [IDENTITY, 'liveRotationKey'],
        [PENDING, 'pendingDeletion'],
      ] as const) {
        await logins.putLogin(
          identity,
          publicKey.keyType,
          publicKey.key,
          { location: 'inline', key: privateKey },
          status,
        );
      }

      // Add events
      for (const owner of [IDENTITY, OTHER, PENDING]) {
        await events.insert(makeRow(owner, 1n));
        await events.insert(makeRow(owner, 2n));
      }

      // Test sweeping
      await driver.sweep(new FileStore(new MemoryFileStoreDriver()));

      expect(await events.getAll(IDENTITY)).toHaveLength(2);
      expect(await events.getAll(OTHER)).toEqual([]);
      expect(await events.getAll(PENDING)).toEqual([]);
    });
  });
});
