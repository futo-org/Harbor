import type {
  ILoginRepository,
  LoginOverview,
  LoginRecord,
  LoginStatus,
  PrivateKeyLocation,
  PrivateKeyRecord,
} from '../platform-interfaces/login-repository';
import { LoginRepositoryError } from '../platform-interfaces/login-repository';
import type { ISecureStorage } from '../platform-interfaces/secure-storage';
import type { KeyPair } from '../polycentric-client/types';
import { KeyType, PrivateKey, type PublicKey } from '../proto/v2';
import { bytesToHex, hexToBytes } from '../utils/hex';
import { assertIdentity } from './guards';

/**
 * The full information we have for a login, including the private key.
 */
export type LoginDetails = LoginOverview & {
  privateKey: PrivateKey;
};

/** The set of `LoginStatus` values that count as pending. */
const PENDING_STATUSES: ReadonlySet<LoginStatus> = new Set([
  'pendingSignup',
  'pendingPair',
  'pendingRecovery',
]);

/**
 * LoginStore wraps a platform's login repository with shared input validation.
 * A "login" consists of a key pair and its associated identity.
 * Private keys are kept in secure storage when possible.
 * All functions throw `LoginRepositoryError` on failure.
 */
export class LoginStore {
  constructor(
    private readonly repository: ILoginRepository,
    private readonly secureStorage?: ISecureStorage,
  ) {}

  /**
   * Insert a new login.
   * Secure storage is used when available if `status` is pending.
   * Fails if this identity already has a login with the same public key.
   */
  async putLogin(
    identity: string,
    keyPair: KeyPair,
    status: LoginStatus,
  ): Promise<void> {
    assertIdentity(identity, invalidIdentity);
    assertKeyPair(keyPair);

    const { keyType } = keyPair;
    const publicKey = keyPair.publicKey.key;
    const privateKey = keyPair.privateKey.key;
    const secureStorage = this.secureStorage;

    // Store private key inline if the status is not pending or we have no
    // secure storage provider.
    if (!secureStorage || !PENDING_STATUSES.has(status)) {
      await this.repository.putLogin(
        identity,
        keyType,
        publicKey,
        { location: 'inline', key: privateKey },
        status,
      );

      return;
    }

    // Derive private key location information.
    const record: PrivateKeyRecord = {
      location: secureStorage.provider,
      token: secureStorageKey(identity, keyType, publicKey),
    };

    // Write the login row to the database.
    await this.repository.putLogin(
      identity,
      keyType,
      publicKey,
      record,
      status,
    );

    // Try to store the private key in secure storage and roll back on failure.
    try {
      await secureStorage.set(record.token, encodePrivateKey(privateKey));
    } catch (error) {
      await this.repository
        .deleteLogin(identity, keyType, publicKey, (r) =>
          this.deletePrivateKey(r),
        )
        .catch(() => {});

      throw secureStorageError('store private key', error);
    }
  }

  /**
   * Update the status field of the login.
   */
  async changeLoginStatus(
    identity: string,
    publicKey: PublicKey,
    newStatus: LoginStatus,
  ): Promise<void> {
    assertIdentity(identity, invalidIdentity);
    assertPublicKey(publicKey);

    await this.repository.changeLoginStatus(
      identity,
      publicKey.keyType,
      publicKey.key,
      newStatus,
    );
  }

  /**
   * List the logins, optionally filtered by the associated identity.
   */
  async listLogins(identity?: string): Promise<LoginOverview[]> {
    if (identity !== undefined) {
      assertIdentity(identity, invalidIdentity);
    }

    return this.repository.listLogins(identity);
  }

  /**
   * Retrieve a login along with its private key.
   * Returns `null` if the login does not exist.
   */
  async getLoginDetails(
    identity: string,
    publicKey: PublicKey,
  ): Promise<LoginDetails | null> {
    assertIdentity(identity, invalidIdentity);
    assertPublicKey(publicKey);

    const record = await this.repository.getLoginRecord(
      identity,
      publicKey.keyType,
      publicKey.key,
    );

    if (!record) {
      return null;
    }

    const key = await this.readPrivateKey(record);

    return {
      identity: record.identity,
      publicKey: record.publicKey,
      status: record.status,
      privateKeyLocation: record.privateKeyLocation,
      privateKey: PrivateKey.create({
        keyType: record.publicKey.keyType,
        key,
      }),
    };
  }

  /**
   * Delete a login and its private key.
   */
  async deleteLogin(identity: string, publicKey: PublicKey): Promise<void> {
    assertIdentity(identity, invalidIdentity);
    assertPublicKey(publicKey);

    await this.repository.deleteLogin(
      identity,
      publicKey.keyType,
      publicKey.key,
      (record) => this.deletePrivateKey(record),
    );
  }

  /**
   * Finish deleting every login that is pending deletion.
   */
  async sweepLogins(): Promise<void> {
    await this.repository.sweepLogins((record) =>
      this.deletePrivateKey(record),
    );
  }

  /**
   * Migrate inline private keys to use secure storage, if it's available.
   * The inline private keys are kept for now just in case.
   */
  async migrateKeyPairs(): Promise<void> {
    const secureStorage = this.secureStorage;
    if (!secureStorage) {
      return;
    }

    const logins = await this.repository.listLogins();

    for (const login of logins) {
      if (login.privateKeyLocation !== 'inline') {
        continue;
      }

      const { identity } = login;
      const { keyType, key: publicKey } = login.publicKey;

      const record = await this.repository.getLoginRecord(
        identity,
        keyType,
        publicKey,
      );

      if (!record) {
        continue;
      }

      const privateKey = resolvePrivateKey(record);
      if (privateKey.location !== 'inline') {
        continue;
      }

      const token = secureStorageKey(identity, keyType, publicKey);

      try {
        await secureStorage.set(token, encodePrivateKey(privateKey.key));
      } catch (error) {
        throw secureStorageError('migrate private key', error);
      }

      await this.repository.updateKeyLocation(
        identity,
        keyType,
        publicKey,
        { location: secureStorage.provider, token },
        false,
      );
    }
  }

  /** Read the private key of a login from wherever it is stored. */
  private async readPrivateKey(record: LoginRecord): Promise<Uint8Array> {
    const privateKey = resolvePrivateKey(record);
    if (privateKey.location === 'inline') {
      return privateKey.key;
    }

    const secureStorage = this.secureStorageFor(privateKey.location);

    let encodedPrivateKey: string | null;
    try {
      encodedPrivateKey = await secureStorage.get(privateKey.token);
    } catch (error) {
      throw secureStorageError('read private key', error);
    }

    if (encodedPrivateKey === null) {
      throw new LoginRepositoryError(
        'private key storage',
        'private key is missing from secure storage',
      );
    }

    const privateKeyBytes = decodePrivateKey(encodedPrivateKey);
    if (!privateKeyBytes) {
      throw new LoginRepositoryError(
        'private key storage',
        'private key in secure storage is malformed',
      );
    }

    return privateKeyBytes;
  }

  /** Delete a private key that is not stored inline. */
  private async deletePrivateKey(record: LoginRecord): Promise<void> {
    const privateKey = resolvePrivateKey(record);
    if (privateKey.location === 'inline') {
      return;
    }

    const secureStorage = this.secureStorageFor(privateKey.location);

    try {
      await secureStorage.delete(privateKey.token);
    } catch (error) {
      throw secureStorageError('delete private key', error);
    }
  }

  /**
   * Get the secure storage for a private key location, or throw if it does
   * not match the one we have.
   */
  private secureStorageFor(
    location: Exclude<PrivateKeyLocation, 'inline'>,
  ): ISecureStorage {
    if (!this.secureStorage) {
      throw new LoginRepositoryError(
        'unsupported key location',
        `private key is stored in ${location} but no secure storage is available`,
      );
    }

    if (this.secureStorage.provider !== location) {
      throw new LoginRepositoryError(
        'unsupported key location',
        `private key is stored in ${location} but secure storage is ${this.secureStorage.provider}`,
      );
    }

    return this.secureStorage;
  }
}

/**
 * Resolve the stored private key fields of a login into a `PrivateKeyRecord`.
 */
function resolvePrivateKey(record: LoginRecord): PrivateKeyRecord {
  const location = record.privateKeyLocation;

  // Return the included private key bytes for inline keys.
  if (location === 'inline') {
    if (!record.privateKeyBytes) {
      throw new LoginRepositoryError(
        'private key storage',
        'inline private key is missing',
      );
    }

    return { location, key: record.privateKeyBytes };
  }

  // Require a lookup token if the private key is not inline.
  if (!record.privateKeyToken) {
    throw new LoginRepositoryError(
      'private key storage',
      'private key token is missing',
    );
  }

  return { location, token: record.privateKeyToken };
}

/**
 * The secure storage key for a login's private key.
 * Must be a string that is compatible with the secure storage providers.
 */
export function secureStorageKey(
  identity: string,
  keyType: KeyType,
  publicKey: Uint8Array,
): string {
  return `${identity}_${keyType}_${bytesToHex(publicKey)}`;
}

/** Encode private key bytes as a secure storage value. */
export function encodePrivateKey(privateKey: Uint8Array): string {
  return bytesToHex(privateKey);
}

/** Decode a secure storage value into private key bytes. */
export function decodePrivateKey(value: string): Uint8Array | undefined {
  return hexToBytes(value);
}

function secureStorageError(
  action: string,
  error: unknown,
): LoginRepositoryError {
  if (error instanceof LoginRepositoryError) {
    return error;
  }
  return new LoginRepositoryError(
    'private key storage',
    `${action}: ${error}`,
    { cause: error },
  );
}

const ED25519_PUBLIC_KEY_LENGTH = 32;
const ED25519_PRIVATE_KEY_LENGTH = 32;

const invalidIdentity = (message: string) =>
  new LoginRepositoryError('invalid identity key', message);

function assertSupportedKeyType(keyType: KeyType): void {
  if (keyType !== KeyType.ED25519) {
    throw new LoginRepositoryError(
      'unsupported key type',
      `unsupported key type: ${keyType}`,
    );
  }
}

function assertPublicKey(publicKey: PublicKey): void {
  assertSupportedKeyType(publicKey.keyType);
  if (publicKey.key.length !== ED25519_PUBLIC_KEY_LENGTH) {
    throw new LoginRepositoryError(
      'invalid key pair',
      `public key must be ${ED25519_PUBLIC_KEY_LENGTH} bytes`,
    );
  }
}

function assertKeyPair(keyPair: KeyPair): void {
  assertSupportedKeyType(keyPair.keyType);
  if (
    keyPair.publicKey.keyType !== keyPair.keyType ||
    keyPair.privateKey.keyType !== keyPair.keyType
  ) {
    throw new LoginRepositoryError(
      'invalid key pair',
      'key types within the key pair do not match',
    );
  }
  if (keyPair.publicKey.key.length !== ED25519_PUBLIC_KEY_LENGTH) {
    throw new LoginRepositoryError(
      'invalid key pair',
      `public key must be ${ED25519_PUBLIC_KEY_LENGTH} bytes`,
    );
  }
  if (keyPair.privateKey.key.length !== ED25519_PRIVATE_KEY_LENGTH) {
    throw new LoginRepositoryError(
      'invalid key pair',
      `private key must be ${ED25519_PRIVATE_KEY_LENGTH} bytes`,
    );
  }
}
