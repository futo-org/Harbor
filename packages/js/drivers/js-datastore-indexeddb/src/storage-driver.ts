import type { FileStore, IStorageDriver, LoginId } from '@polycentric/js-sdk';
import { DatabaseError, v2 as Proto } from '@polycentric/js-sdk';
import { IndexedDBDatabase } from './database';
import { IndexedDBEventRepository } from './event-repository';
import { IndexedDBLoginRepository } from './login-repository';

/**
 * Stored representation of the active login in the `loginState` store.
 */
type ActiveLoginEntry = LoginId & { name: 'activeLogin' };

export class IndexedDBStorageDriver implements IStorageDriver {
  private readonly database: IndexedDBDatabase;

  private static readonly LOGIN_STATE_STORE = 'loginState';
  private static readonly ACTIVE_LOGIN_KEY = 'activeLogin';

  private constructor(databaseName: string) {
    this.database = new IndexedDBDatabase(databaseName);
  }

  static async create(databaseName: string): Promise<IndexedDBStorageDriver> {
    const driver = new IndexedDBStorageDriver(databaseName);
    await driver.database.initialize();
    return driver;
  }

  createEventRepository() {
    return new IndexedDBEventRepository(this.database);
  }

  createLoginRepository() {
    return new IndexedDBLoginRepository(this.database);
  }

  async setActiveLogin(login: LoginId | null): Promise<void> {
    try {
      const store = this.loginStateStore('readwrite');

      if (login) {
        const entry: ActiveLoginEntry = {
          ...login,
          name: IndexedDBStorageDriver.ACTIVE_LOGIN_KEY,
        };

        await IndexedDBDatabase.requestAsPromise(store.put(entry));
      } else {
        await IndexedDBDatabase.requestAsPromise(
          store.delete(IndexedDBStorageDriver.ACTIVE_LOGIN_KEY),
        );
      }

      store.transaction.commit();
    } catch (error) {
      throw new DatabaseError(`set active login: ${error}`, error);
    }
  }

  async getActiveLogin(): Promise<LoginId | null> {
    try {
      const store = this.loginStateStore('readonly');

      const entry = await IndexedDBDatabase.requestAsPromise<
        ActiveLoginEntry | undefined
      >(store.get(IndexedDBStorageDriver.ACTIVE_LOGIN_KEY));

      if (!entry) {
        return null;
      }

      return {
        identity: entry.identity,
        publicKey: Proto.PublicKey.create({
          keyType: entry.publicKey.keyType,
          key: entry.publicKey.key,
        }),
      };
    } catch (error) {
      throw new DatabaseError(`get active login: ${error}`, error);
    }
  }

  async sweep(fileStore: FileStore): Promise<void> {
    const eventStore = IndexedDBEventRepository.STORE_NAME;
    const loginStore = IndexedDBLoginRepository.STORE_NAME;

    // Delete events/content from stale owners.
    try {
      // Do the reading and writing in one transaction.
      const transaction = this.database.createTransaction(
        [loginStore, eventStore],
        'readwrite',
      );

      const liveOwners = await this.liveOwnersFrom(
        transaction.objectStore(loginStore),
      );

      const events = transaction.objectStore(eventStore);

      // Use the primary key to skip to each owner's events and delete the
      // entries for each stale owner.
      await new Promise<void>((resolve, reject) => {
        const request = events.openKeyCursor();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) {
            return resolve();
          }

          const [owner] = cursor.key as [string, ...IDBValidKey[]];

          // Delete all events belonging to this owner if it's stale.
          if (!liveOwners.has(owner)) {
            events.delete(IDBKeyRange.bound([owner], [owner, []]));
          }

          // Skip to the first event from a different owner.
          cursor.continue([owner, []]);
        };
      });

      transaction.commit();
    } catch (error) {
      throw new DatabaseError(`sweep events: ${error}`, error);
    }

    // Delete blobs from stale owners.
    await fileStore.sweep(async () => {
      try {
        const transaction = this.database.createTransaction(
          loginStore,
          'readonly',
        );

        return await this.liveOwnersFrom(transaction.objectStore(loginStore));
      } catch (error) {
        throw new DatabaseError(`list live owners: ${error}`, error);
      }
    });
  }

  /* Get all identities that we have a login for. **/
  private async liveOwnersFrom(logins: IDBObjectStore): Promise<Set<string>> {
    const entries = await IndexedDBDatabase.requestAsPromise<
      { identity: string; status: string }[]
    >(logins.getAll());

    return new Set(
      entries
        .filter((entry) => entry.status !== 'pendingDeletion')
        .map((entry) => entry.identity),
    );
  }

  private loginStateStore(mode: IDBTransactionMode): IDBObjectStore {
    return this.database
      .createTransaction(IndexedDBStorageDriver.LOGIN_STATE_STORE, mode)
      .objectStore(IndexedDBStorageDriver.LOGIN_STATE_STORE);
  }
}
