import type { PrivateKeyLocation } from './login-repository';

/**
 * Barebones key/value interface over a platform's secure storage API that may
 * be implemented to store private keys separate from other client data.
 *
 * Keys are restricted to alphanumeric characters, `.`, `-`, and `_`.
 *
 * Assume any function can throw unless specified otherwise.
 */
export interface ISecureStorage {
  /**
   * The provider backing this storage.
   * The active secure storage provider of a secret should match the one
   * recorded when writing the secret.
   */
  readonly provider: Exclude<PrivateKeyLocation, 'inline'>;

  /**
   * Get the value stored under `key`.
   * Returns `null` if no entry is found at `key`.
   */
  get(key: string): Promise<string | null>;

  /**
   * Store `value` under `key`.
   * Replaces any value previously stored at `key`.
   */
  set(key: string, value: string): Promise<void>;

  /**
   * Delete the value stored under `key`.
   * Does nothing if there is no matching entry.
   */
  delete(key: string): Promise<void>;
}
