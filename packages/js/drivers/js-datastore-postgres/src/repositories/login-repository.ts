import type {
  ILoginRepository,
  KeyType,
  LoginOverview,
  LoginRecord,
  LoginStatus,
  PrivateKeyLocation,
  PrivateKeyRecord,
} from '@polycentric/js-sdk';
import { LoginRepositoryError, v2 as Proto } from '@polycentric/js-sdk';
import { DrizzleQueryError, type SQL, sql } from 'drizzle-orm';
import { all, type PgDb } from '../database.js';

interface LoginRow {
  identity: string;
  key_type: number;
  public_key: Uint8Array;
  status: string;
  private_key_location: string;
  private_key: Uint8Array | null;
  private_key_token: string | null;
}

const bytes = (value: Uint8Array): Buffer => Buffer.from(value);

/**
 * LoginRepository provides Postgres-based storage for logins.
 *
 * Inputs are trusted; validation is the responsibility of the login store.
 */
export class LoginRepository implements ILoginRepository {
  constructor(private readonly db: PgDb) {}

  async putLogin(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
    privateKey: PrivateKeyRecord,
    status: LoginStatus,
  ): Promise<void> {
    const inlineKey = privateKey.location === 'inline' ? privateKey.key : null;
    const token = privateKey.location === 'inline' ? null : privateKey.token;

    try {
      const rows = await all(
        this.db,
        sql`
          INSERT INTO logins (
            identity, key_type, public_key, status, private_key_location,
            private_key, private_key_token
          )
          VALUES (
            ${identity}, ${keyType}, ${bytes(publicKey)}, ${status},
            ${privateKey.location}, ${inlineKey ? bytes(inlineKey) : null}, ${token}
          )
          ON CONFLICT DO NOTHING
          RETURNING 1
        `,
      );

      if (rows.length === 0) {
        throw new LoginRepositoryError(
          'already exists',
          'login already exists',
        );
      }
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
      const rows = await all(
        this.db,
        sql`
          UPDATE logins SET status = ${newStatus}
          WHERE identity = ${identity}
            AND key_type = ${keyType}
            AND public_key = ${bytes(publicKey)}
            AND status <> 'pendingDeletion'
          RETURNING 1
        `,
      );

      if (rows.length === 0) {
        throw new LoginRepositoryError('not found', 'login not found');
      }
    } catch (error) {
      throw toLoginRepositoryError('change login status', error);
    }
  }

  async listLogins(identity?: string): Promise<LoginOverview[]> {
    try {
      const filter =
        identity === undefined ? sql`` : sql`AND identity = ${identity}`;

      const rows = await all<OverviewRow>(
        this.db,
        sql`
          SELECT identity, key_type, public_key, status, private_key_location
          FROM logins
          WHERE status <> 'pendingDeletion' ${filter}
        `,
      );

      return rows.map(toLoginOverview);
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
      const [row] = await all<LoginRow>(
        this.db,
        sql`
          SELECT * FROM logins
          WHERE identity = ${identity}
            AND key_type = ${keyType}
            AND public_key = ${bytes(publicKey)}
            AND status <> 'pendingDeletion'
          LIMIT 1
        `,
      );

      if (!row) {
        return null;
      }

      return toLoginRecord(row);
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
      let assignments: SQL;
      if (newKey.location === 'inline') {
        assignments = sql`
          private_key_location = 'inline',
          private_key = ${bytes(newKey.key)},
          private_key_token = NULL
        `;
      } else {
        const wipe = wipeInlineKey ? sql`, private_key = NULL` : sql``;

        assignments = sql`
          private_key_location = ${newKey.location},
          private_key_token = ${newKey.token}
          ${wipe}
        `;
      }

      const rows = await all(
        this.db,
        sql`
          UPDATE logins SET ${assignments}
          WHERE identity = ${identity}
            AND key_type = ${keyType}
            AND public_key = ${bytes(publicKey)}
            AND status <> 'pendingDeletion'
          RETURNING 1
        `,
      );

      if (rows.length === 0) {
        throw new LoginRepositoryError('not found', 'login not found');
      }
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
    try {
      // Mark deletion as pending.
      const [row] = await all<LoginRow>(
        this.db,
        sql`
          UPDATE logins SET status = 'pendingDeletion'
          WHERE identity = ${identity}
            AND key_type = ${keyType}
            AND public_key = ${bytes(publicKey)}
          RETURNING *
        `,
      );

      if (!row) {
        return;
      }

      await this.finishDeletion(row, deletePrivateKey);
    } catch (error) {
      throw toLoginRepositoryError('delete login', error);
    }
  }

  async sweepLogins(
    deletePrivateKey: ((record: LoginRecord) => Promise<void>) | undefined,
  ): Promise<void> {
    try {
      const rows = await all<LoginRow>(
        this.db,
        sql`SELECT * FROM logins WHERE status = 'pendingDeletion'`,
      );

      for (const row of rows) {
        await this.finishDeletion(row, deletePrivateKey);
      }
    } catch (error) {
      throw toLoginRepositoryError('sweep logins', error);
    }
  }

  /**
   * Ensure that any external private key data is deleted and then delete the
   * login's row from the database.
   */
  private async finishDeletion(
    row: LoginRow,
    deletePrivateKey: ((record: LoginRecord) => Promise<void>) | undefined,
  ): Promise<void> {
    // Delete the private key from secure storage if needed.
    if (row.private_key_location !== 'inline' && deletePrivateKey) {
      await deletePrivateKey(toLoginRecord(row));
    }

    // Remove the row from the database.
    await this.db.execute(sql`
      DELETE FROM logins
      WHERE identity = ${row.identity}
        AND key_type = ${row.key_type}
        AND public_key = ${bytes(row.public_key)}
    `);
  }
}

type OverviewRow = Pick<
  LoginRow,
  'identity' | 'key_type' | 'public_key' | 'status' | 'private_key_location'
>;

function toLoginOverview(row: OverviewRow): LoginOverview {
  return {
    publicKey: Proto.PublicKey.create({
      keyType: row.key_type,
      key: new Uint8Array(row.public_key),
    }),
    identity: row.identity,
    status: row.status as LoginStatus,
    privateKeyLocation: row.private_key_location as PrivateKeyLocation,
  };
}

function toLoginRecord(row: LoginRow): LoginRecord {
  return {
    ...toLoginOverview(row),
    privateKeyBytes: row.private_key ? new Uint8Array(row.private_key) : null,
    privateKeyToken: row.private_key_token,
  };
}

function toLoginRepositoryError(
  message: string,
  error: unknown,
): LoginRepositoryError {
  if (error instanceof LoginRepositoryError) {
    return error;
  }

  // A query error contains query data, which may include private information.
  // We should use the inner error instead.
  if (error instanceof DrizzleQueryError) {
    error = error.cause;
  }
  return new LoginRepositoryError('db', `${message}: ${error}`, {
    cause: error,
  });
}
