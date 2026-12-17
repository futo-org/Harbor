import type { PolycentricCoreLike } from '@polycentric/js-wasm';
import type { Collection } from '../constants';
import type { IFileStoreDriver } from '../platform-interfaces/file-store-driver';
import type { ISecureStorage } from '../platform-interfaces/secure-storage';
import type { IStorageDriver } from '../platform-interfaces/storage-driver';
import type * as Proto from '../proto/v2';

export interface KeyPair {
  keyType: Proto.KeyType;
  privateKey: Proto.PrivateKey;
  publicKey: Proto.PublicKey;
}

export type LocalBundle = {
  signedEvent: Proto.SignedEvent;
  contentBytes?: Uint8Array;
};

export type BuildEventArgs = {
  collection: Collection | number;
  content: Proto.Content;
};

export type BuiltEvent = {
  event: Proto.Event;
  eventKey: Proto.EventKey;
  contentBytes: Uint8Array;
};

export type CommitEventArgs = {
  signedEvent: Proto.SignedEvent;
  content: Proto.Content;
  contentBytes: Uint8Array;
};

export type NewBlob = {
  digest: Proto.ContentDigest;
  bytes: Uint8Array;
};

export type CreateEventArgs = {
  collection: Collection | number;
  content: Proto.Content;
  blobs?: NewBlob[];
};

export type IdentityDeletionResult = {
  server: string;
  deleted: boolean;
  error?: unknown;
};

export type CreatedEvent = {
  signedEvent: Proto.SignedEvent;
  event: Proto.Event;
  eventKey: Proto.EventKey;
  signer: Proto.PublicKey;
  eventBytes: Uint8Array;
  content: Proto.Content;
  contentBytes: Uint8Array;
  blobs: NewBlob[];
};

/**
 * PolycentricClientConfig defines the dependencies and configuration for a PolycentricClient.
 */
export interface PolycentricClientConfig {
  /**
   * The uniffi-generated `PolycentricCore` instance from
   * `@polycentric/react-native`. Owns crypto, local stores, image
   * processing, and gRPC client transport.
   */
  core: PolycentricCoreLike;
  storageDriver: IStorageDriver;
  filestoreDriver: IFileStoreDriver;
  secureStorage?: ISecureStorage;
  /**
   * Default gRPC-web URLs to be used when logged out or when first creating a
   * new identity.
   */
  seedServers?: string[];
  /**
   * False when the storage drivers do not survive a restart (e.g. the
   * in-memory fallback used when private browsing blocks IndexedDB).
   * UIs should not offer identity creation/pairing in that case.
   */
  persistentStorage?: boolean;
  /** Stamped on every event this client builds. */
  application?: Proto.Application;
}
