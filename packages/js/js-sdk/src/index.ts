export type { EventPushIssues } from '@polycentric/js-wasm';
export { ContentManager } from './client-internal/content-manager';
export type {
  ContentCreatedPayload,
  ServerPushResult,
} from './client-internal/event-service';
export { EventService } from './client-internal/event-service';
export type {
  IdentityDraft,
  IdentityState,
  IdentityUpdate,
  PublishArgs,
} from './client-internal/identity-manager';
export { IdentityManager } from './client-internal/identity-manager';
export type {
  PendingLogin,
  SignupInfo,
} from './client-internal/login-manager';
export { LoginManager } from './client-internal/login-manager';
export type { PairingSession } from './client-internal/pairing-session-manager';
export {
  PAIRING_SESSION_TTL_MILLIS,
  PairingSessionManager,
} from './client-internal/pairing-session-manager';
export type { Collection } from './constants';
export {
  COLLECTION,
  HydrationStrategy,
  KEY_TYPE,
  SyncStrategy,
} from './constants';
export { CryptoManager } from './crypto/crypto-manager';
export {
  createServerJwt,
  DEFAULT_EXPIRY_SECONDS,
  type ServerJwtClaims,
} from './crypto/server-jwt';
export { EventStore } from './data-store/event-store';
export { LoginStore } from './data-store/login-store';
export type { Repositories } from './data-store/storage-handle';
export { StorageHandle } from './data-store/storage-handle';
export * from './errors';
export * as Errors from './errors';
export { FileStore } from './file-store/file-store';
export {
  MemoryFileStoreDriver,
  MemoryStorageDriver,
} from './memory-storage/memory-storage';
export type { ICryptoManager } from './platform-interfaces/crypto-manager';
export type {
  ContentStatus,
  EventKey,
  EventRepositoryErrorCode,
  EventRow,
  IEventRepository,
} from './platform-interfaces/event-repository';
export { EventRepositoryError } from './platform-interfaces/event-repository';
export type {
  FileStoreEntry,
  FileStoreErrorCode,
  IFileStoreDriver,
} from './platform-interfaces/file-store-driver';
export {
  FileStoreError,
  MAX_PATH_BYTES,
  MAX_SEGMENT_BYTES,
} from './platform-interfaces/file-store-driver';
export type {
  ILoginRepository,
  LoginDetails,
  LoginId,
  LoginOverview,
  LoginRepositoryErrorCode,
  LoginStatus,
  PrivateKeyLocation,
} from './platform-interfaces/login-repository';
export { LoginRepositoryError } from './platform-interfaces/login-repository';
export type { IStorageDriver } from './platform-interfaces/storage-driver';
export type {
  CreatedEvent,
  CreateEventArgs,
  IdentityDeletionResult,
  KeyPair,
  NewBlob,
  PolycentricClientConfig,
} from './polycentric-client';
export { PolycentricClient } from './polycentric-client';
export type * as v1Types from './proto/polycentric';
export * as v1 from './proto/polycentric';
// Re-export commonly used v1 types (namespaced v2 types don't conflict)
export {
  Claim,
  ClaimFieldEntry,
  ContentType,
  Delete,
  Event,
  Events,
  ImageManifest,
  Opinion,
  Pointer,
  Post,
  Process,
  RangesForSystem,
  SignedEvent,
} from './proto/polycentric';
export { KeyType, PublicKey } from './proto/polycentric/v2/keypair';
export type * as v2Types from './proto/v2';
export * as v2 from './proto/v2';
export * from './utils/base64';
export * from './utils/bytes';
export * from './utils/hex';
export * from './utils/moderation';
export * from './utils/path';
export * from './utils/rust-types';
