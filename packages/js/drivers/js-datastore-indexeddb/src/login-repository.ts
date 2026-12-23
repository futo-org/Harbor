import type {
  ILoginRepository,
  KeyType,
  LoginOverview,
  LoginRecord,
  LoginStatus,
  PrivateKeyLocation,
  PrivateKeyRecord,
} from '@polycentric/js-sdk';
import {
  bytesToHex,
  hexToBytes,
  LoginRepositoryError,
  v2 as Proto,
} from '@polycentric/js-sdk';
import { IndexedDBDatabase } from './database';

/**
 * Stored representation of a login in IndexedDB.
 */
interface LoginEntry {
  identity: string;
  keyType: number;
  publicKeyHex: string;
  status: string;
  privateKeyLocation: string;
  privateKeyHex?: string;
  privateKeyToken?: string;
}

/**
 * IndexedDBLoginRepository provides IndexedDB-based storage for logins.
 *
 * Inputs are trusted; validation is the responsibility of the login store.
 */
export class IndexedDBLoginRepository implements ILoginRepository {
  private readonly database: IndexedDBDatabase;

  static readonly STORE_NAME = 'logins';
  static readonly STATUS_INDEX = 'idx_logins_status';

  constructor(database: IndexedDBDatabase) {
    this.database = database;
  }

  async putLogin(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
    privateKey: PrivateKeyRecord,
    status: LoginStatus,
  ): Promise<void> {
    const entry: LoginEntry = {
      identity,
      keyType,
      publicKeyHex: bytesToHex(publicKey),
      status,
      privateKeyLocation: privateKey.location,
    };

    if (privateKey.location === 'inline') {
      entry.privateKeyHex = bytesToHex(privateKey.key);
    } else {
      entry.privateKeyToken = privateKey.token;
    }

    try {
      const store = this.store('readwrite');
      await IndexedDBDatabase.requestAsPromise(store.add(entry));
      store.transaction.commit();
    } catch (error) {
      throw toLoginRepositoryError('put login', error);
    }
  }

  async changeLoginStatus(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
    newStatus: LoginStatus,
  ): Promise<void> {
    try {
      const store = this.store('readwrite');

      const entry = await IndexedDBDatabase.requestAsPromise<
        LoginEntry | undefined
      >(store.get(entryKey(identity, keyType, publicKey)));

      if (!entry || entry.status === 'pendingDeletion') {
        throw new LoginRepositoryError('not found', 'login not found');
      }

      await IndexedDBDatabase.requestAsPromise(
        store.put({ ...entry, status: newStatus }),
      );

      store.transaction.commit();
    } catch (error) {
      throw toLoginRepositoryError('change login status', error);
    }
  }

  async listLogins(identity?: string): Promise<LoginOverview[]> {
    try {
      const store = this.store('readonly');

      let query: IDBKeyRange | undefined;
      if (identity) {
        query = IDBKeyRange.bound([identity], [identity, []]);
      }

      const entries = await IndexedDBDatabase.requestAsPromise<LoginEntry[]>(
        store.getAll(query),
      );

      return entries
        .filter((entry) => entry.status !== 'pendingDeletion')
        .map(toLoginOverview);
    } catch (error) {
      throw toLoginRepositoryError('list logins', error);
    }
  }

  async getLoginRecord(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
  ): Promise<LoginRecord | null> {
    try {
      const store = this.store('readonly');

      const entry = await IndexedDBDatabase.requestAsPromise<
        LoginEntry | undefined
      >(store.get(entryKey(identity, keyType, publicKey)));

      if (!entry || entry.status === 'pendingDeletion') {
        return null;
      }

      return toLoginRecord(entry);
    } catch (error) {
      throw toLoginRepositoryError('get login record', error);
    }
  }

  async updateKeyLocation(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
    newKey: PrivateKeyRecord,
    wipeInlineKey: boolean,
  ): Promise<void> {
    try {
      const store = this.store('readwrite');

      // Retrieve login entry.
      const entry = await IndexedDBDatabase.requestAsPromise<
        LoginEntry | undefined
      >(store.get(entryKey(identity, keyType, publicKey)));

      if (!entry || entry.status === 'pendingDeletion') {
        throw new LoginRepositoryError('not found', 'login not found');
      }

      // Write new private key information.
      const updated: LoginEntry = {
        ...entry,
        privateKeyLocation: newKey.location,
      };

      if (newKey.location === 'inline') {
        updated.privateKeyHex = bytesToHex(newKey.key);
        delete updated.privateKeyToken;
      } else {
        updated.privateKeyToken = newKey.token;

        if (wipeInlineKey) {
          delete updated.privateKeyHex;
        }
      }

      // Write updated login entry.
      await IndexedDBDatabase.requestAsPromise(store.put(updated));

      store.transaction.commit();
    } catch (error) {
      throw toLoginRepositoryError('update key location', error);
    }
  }

  async deleteLogin(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
    deletePrivateKey: ((record: LoginRecord) => Promise<void>) | undefined,
  ): Promise<void> {
    const key = entryKey(identity, keyType, publicKey);

    try {
      // Mark the login as pending deletion as one transaction.
      const store = this.store('readwrite');

      const entry = await IndexedDBDatabase.requestAsPromise<
        LoginEntry | undefined
      >(store.get(key));

      if (!entry) {
        store.transaction.commit();
        return;
      }

      const pendingEntry: LoginEntry = { ...entry, status: 'pendingDeletion' };
      await IndexedDBDatabase.requestAsPromise(store.put(pendingEntry));
      store.transaction.commit();

      await this.finishDeletion(pendingEntry, deletePrivateKey);
    } catch (error) {
      throw toLoginRepositoryError('delete login', error);
    }
  }

  async sweepLogins(
    deletePrivateKey: ((record: LoginRecord) => Promise<void>) | undefined,
  ): Promise<void> {
    try {
      // Find all logins that are pending deletion.
      const index = this.store('readonly').index(
        IndexedDBLoginRepository.STATUS_INDEX,
      );

      const entries = await IndexedDBDatabase.requestAsPromise<LoginEntry[]>(
        index.getAll('pendingDeletion'),
      );

      // Try deleting each one.
      for (const entry of entries) {
        await this.finishDeletion(entry, deletePrivateKey);
      }
    } catch (error) {
      throw toLoginRepositoryError('sweep logins', error);
    }
  }

  /**
   * Ensure that any external private key data is deleted and then delete the
   * login's row from the database.
   * This method does its work in a new transaction.
   */
  private async finishDeletion(
    entry: LoginEntry,
    deletePrivateKey: ((record: LoginRecord) => Promise<void>) | undefined,
  ): Promise<void> {
    // Delete the private key outside of any transaction.
    if (entry.privateKeyLocation !== 'inline' && deletePrivateKey) {
      await deletePrivateKey(toLoginRecord(entry));
    }

    // Delete the login's entry in a new transaction.
    const store = this.store('readwrite');

    await IndexedDBDatabase.requestAsPromise(
      store.delete([entry.identity, entry.keyType, entry.publicKeyHex]),
    );

    store.transaction.commit();
  }

  private store(mode: IDBTransactionMode): IDBObjectStore {
    return this.database
      .createTransaction(IndexedDBLoginRepository.STORE_NAME, mode)
      .objectStore(IndexedDBLoginRepository.STORE_NAME);
  }
}

function entryKey(
  identity: string,
  keyType: KeyType,
  publicKey: Uint8Array,
): IDBValidKey {
  return [identity, keyType, bytesToHex(publicKey)];
}

function toLoginOverview(entry: LoginEntry): LoginOverview {
  return {
    publicKey: Proto.PublicKey.create({
      keyType: entry.keyType,
      key: decodeHex(entry.publicKeyHex),
    }),
    identity: entry.identity,
    status: entry.status as LoginStatus,
    privateKeyLocation: entry.privateKeyLocation as PrivateKeyLocation,
  };
}

function toLoginRecord(entry: LoginEntry): LoginRecord {
  return {
    ...toLoginOverview(entry),
    privateKeyBytes:
      entry.privateKeyHex === undefined ? null : decodeHex(entry.privateKeyHex),
    privateKeyToken: entry.privateKeyToken ?? null,
  };
}

function decodeHex(hex: string): Uint8Array {
  const bytes = hexToBytes(hex);

  if (!bytes) {
    throw new LoginRepositoryError('db', 'stored key has invalid hex');
  }

  return bytes;
}

function toLoginRepositoryError(
  message: string,
  error: unknown,
): LoginRepositoryError {
  if (error instanceof LoginRepositoryError) {
    return error;
  }
  if (error instanceof DOMException && error.name === 'ConstraintError') {
    return new LoginRepositoryError('already exists', `${message}: ${error}`, {
      cause: error,
    });
  }
  return new LoginRepositoryError('db', `${message}: ${error}`, {
    cause: error,
  });
}
