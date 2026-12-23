import type { KeyType, PublicKey } from '../proto/v2';

/**
 * Uniquely identifies a login.
 */
export type LoginId = {
  identity: string;
  publicKey: PublicKey;
};

/**
 * The information we get back when we list out logins.
 */
export type LoginOverview = LoginId & {
  status: LoginStatus;
  privateKeyLocation: PrivateKeyLocation;
};

export type PrivateKeyLocation = 'inline' | 'expo-secure-storage';

/**
 * Where a login's private key is stored and how to find it.
 *
 * Inline keys are included in the record.
 * For keys stored elsewhere, the record specifies which provider it is stored
 * with and what token can be used with the provider to retrieve it.
 */
export type PrivateKeyRecord =
  | { location: 'inline'; key: Uint8Array }
  | { location: Exclude<PrivateKeyLocation, 'inline'>; token: string };

/**
 * A login as stored in the login repository.
 * The private key's bytes may be provided here or may require consulting
 * a secure storage provider.
 */
export type LoginRecord = LoginOverview & {
  privateKeyBytes?: Uint8Array | null;
  privateKeyToken?: string | null;
};

/**
 * The identity events are always the source of truth for a key, but our local
 * status for a key pair informs what events we should create or expect to
 * receive.
 */
export type LoginStatus =
  /**
   * This key pair in this login is being used to create a new identity but we
   * have not yet confirmed that the identity genesis event has been created
   * and persisted locally.
   */
  | 'pendingSignup'

  /**
   * This key pair in this login is being used to pair to an identity but we
   * have not yet confirmed that an identity chain authorizing it has been
   * persisted locally.
   */
  | 'pendingPair'

  /**
   * This key pair in this login is being used to recover an identity using a
   * backup, but we have not yet confirmed that the recovery identity event has
   * been created and persisted locally.
   */
  | 'pendingRecovery'

  /**
   * This login is believed to be authorized for signing events and rotating
   * the identity state.
   */
  | 'liveRotationKey'

  /**
   * This login is believed to be authorized for signing events.
   */
  | 'liveSigningKey'

  /**
   * This login is believed to be revoked.
   */
  | 'revoked'

  /**
   * We are in the process of deleting this login, but we have not yet
   * confirmed that the private key has been deleted.
   *
   * This status is most useful when the private key is stored elsewhere.
   * If deleting the private key fails, the row is left with this status.
   *
   * Logins with this status should be handled by the next sweep and other
   * functions will ignore them.
   */
  | 'pendingDeletion';

/**
 * Barebones interface for storing logins that each platform should
 * implement.
 * A "login" consists of a keypair and an associated identity.
 * Application code should interface with the login store instead.
 *
 * Assume any function can throw unless specified otherwise.
 * Implementations should only throw instances of `LoginRepositoryError`.
 */
export interface ILoginRepository {
  /**
   * Insert a new login.
   * Fails if this identity already has a login with the same public key.
   */
  putLogin(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
    privateKey: PrivateKeyRecord,
    status: LoginStatus,
  ): Promise<void>;

  /**
   * Update the status field of the login.
   */
  changeLoginStatus(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
    newStatus: LoginStatus,
  ): Promise<void>;

  /**
   * List the logins, optionally filtered by the associated identity.
   */
  listLogins(identity?: string): Promise<LoginOverview[]>;

  /**
   * Retrieve a login along with where its private key is stored.
   * Returns `null` if the login does not exist or is pending deletion.
   */
  getLoginRecord(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
  ): Promise<LoginRecord | null>;

  /**
   * Change where the private key of a login is stored.
   *
   * For an inline `newKey`:
   * - the inline key is set.
   * - the token is cleared.
   * - `wipeInlineKey` should be false.
   *
   * For a non-inline `newKey`:
   * - the location and token are set as specified.
   * - the inline key is cleared if `wipeInlineKey` is true.
   */
  updateKeyLocation(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
    newKey: PrivateKeyRecord,
    wipeInlineKey: boolean,
  ): Promise<void>;

  /**
   * Delete a login from the local repository.
   * A `deletePrivateKey()` callback should be provided if the private key may
   * not be stored inline.
   */
  deleteLogin(
    identity: string,
    keyType: KeyType,
    publicKey: Uint8Array,
    deletePrivateKey: ((record: LoginRecord) => Promise<void>) | undefined,
  ): Promise<void>;

  /**
   * Finish the deletion of any logins that have a pending deletion status.
   * A `deletePrivateKey()` callback should be provided if the private key may
   * not be stored inline.
   */
  sweepLogins(
    deletePrivateKey: ((record: LoginRecord) => Promise<void>) | undefined,
  ): Promise<void>;
}

/**
 * Login repository implementations should use these error codes.
 * Implementations may fall back to `'db'` even when a more specific error code
 * is applicable.
 */
export type LoginRepositoryErrorCode =
  | 'invalid key pair'
  | 'unsupported key type'
  | 'unsupported key location'
  | 'invalid identity key'
  | 'invalid status'
  | 'already exists'
  | 'not found'
  /** Generic error related to the private key storage provider. */
  | 'private key storage'
  /** Generic database error. */
  | 'db';

export class LoginRepositoryError extends Error {
  override readonly name = 'LoginRepositoryError';

  constructor(
    readonly code: LoginRepositoryErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
