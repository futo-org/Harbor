import type { FileStore, IStorageDriver, LoginId } from '@polycentric/js-sdk';
import { DatabaseError, v2 as Proto } from '@polycentric/js-sdk';
import { sql } from 'drizzle-orm';
import { all, type PgDb } from './database.js';
import { EventRepository } from './repositories/event-repository.js';
import { LoginRepository } from './repositories/login-repository.js';

export class DrizzlePgStorageDriver implements IStorageDriver {
  constructor(private readonly db: PgDb) {}

  createEventRepository() {
    return new EventRepository(this.db);
  }

  createLoginRepository() {
    return new LoginRepository(this.db);
  }

  async setActiveLogin(login: LoginId | null): Promise<void> {
    try {
      if (login) {
        await this.db.execute(sql`
          INSERT INTO active_login (id, identity, key_type, public_key)
          VALUES (
            1, ${login.identity}, ${login.publicKey.keyType},
            ${Buffer.from(login.publicKey.key)}
          )
          ON CONFLICT (id) DO UPDATE SET
            identity = excluded.identity,
            key_type = excluded.key_type,
            public_key = excluded.public_key
        `);
      } else {
        await all(this.db, sql`DELETE FROM active_login`);
      }
    } catch (error) {
      throw new DatabaseError(`set active login: ${error}`, error);
    }
  }

  async getActiveLogin(): Promise<LoginId | null> {
    try {
      const [row] = await all<{
        identity: string;
        key_type: number;
        public_key: Uint8Array;
      }>(
        this.db,
        sql`
          SELECT identity, key_type, public_key FROM active_login
          WHERE id = 1
        `,
      );

      if (!row) {
        return null;
      }

      return {
        identity: row.identity,
        publicKey: Proto.PublicKey.create({
          keyType: row.key_type,
          key: new Uint8Array(row.public_key),
        }),
      };
    } catch (error) {
      throw new DatabaseError(`get active login: ${error}`, error);
    }
  }

  async sweep(fileStore: FileStore): Promise<void> {
    // Delete events/content from stale owners.
    try {
      await this.db.execute(sql`
        DELETE FROM events
        WHERE owner NOT IN (
          SELECT identity FROM logins
          WHERE status <> 'pendingDeletion'
        )
      `);
    } catch (error) {
      throw new DatabaseError(`sweep events: ${error}`, error);
    }

    // Delete blobs from stale owners.
    await fileStore.sweep(() => this.liveOwners());
  }

  /* Get all identities that we have a login for. **/
  private async liveOwners(): Promise<Set<string>> {
    try {
      const rows = await all<{ identity: string }>(
        this.db,
        sql`
          SELECT DISTINCT identity FROM logins
          WHERE status <> 'pendingDeletion'
        `,
      );

      return new Set(rows.map((row) => row.identity));
    } catch (error) {
      throw new DatabaseError(`list live owners: ${error}`, error);
    }
  }
}
