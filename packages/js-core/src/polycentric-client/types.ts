import type { PolycentricCoreLike } from '@polycentric/rs-core-wasm';
import type { Collection } from '../constants';
import type { IFileStoreDriver, IStorageDriver } from '../platform-interfaces';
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
  identityKey: string;
  collection: Collection | number;
  signer: Proto.PublicKey;
  content: Proto.Content;
};

export type BuiltEvent = {
  event: Proto.Event;
  eventKey: Proto.EventKey;
  contentBytes: Uint8Array;
};

export type CommitEventArgs = {
  owner: string;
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
  /**
   * gRPC-web URLs the client should start with. Used to seed
   * `client.servers` before `initialize()` fetches each server's
   * `ServerInfo`.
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
