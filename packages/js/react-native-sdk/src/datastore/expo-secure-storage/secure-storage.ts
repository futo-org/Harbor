import type { ISecureStorage } from '@polycentric/js-sdk';
import * as SecureStore from 'expo-secure-store';

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/** Secure storage provider using expo-secure-storage as the backend. */
class ExpoSecureStorage implements ISecureStorage {
  readonly provider = 'expo-secure-storage';

  get(key: string): Promise<string | null> {
    return SecureStore.getItemAsync(key, OPTIONS);
  }

  set(key: string, value: string): Promise<void> {
    return SecureStore.setItemAsync(key, value, OPTIONS);
  }

  delete(key: string): Promise<void> {
    return SecureStore.deleteItemAsync(key, OPTIONS);
  }
}

/**
 * Try to create an `ExpoSecureStorage` instance.
 * Returns `undefined` if expo-secure-storage is unavailable.
 */
export async function createExpoSecureStorage(): Promise<
  ISecureStorage | undefined
> {
  if (!(await SecureStore.isAvailableAsync())) {
    return undefined;
  }
  return new ExpoSecureStorage();
}
