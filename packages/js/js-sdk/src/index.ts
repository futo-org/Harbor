export type { EventPushIssues } from '@polycentric/js-wasm';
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
export {
  type LoginDetails,
  LoginStore,
} from './data-store/login-store';
export type { PlatformStorageProviders } from './data-store/storage-handle';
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
  LoginId,
  LoginOverview,
  LoginRecord,
  LoginRepositoryErrorCode,
  LoginStatus,
  PrivateKeyLocation,
  PrivateKeyRecord,
} from './platform-interfaces/login-repository';
export { LoginRepositoryError } from './platform-interfaces/login-repository';
export type { ISecureStorage } from './platform-interfaces/secure-storage';
export type { IStorageDriver } from './platform-interfaces/storage-driver';
export { ContentManager } from './polycentric-client/content-manager';
export type {
  ContentCreatedPayload,
  ServerPushResult,
} from './polycentric-client/event-service';
export { EventService } from './polycentric-client/event-service';
export type {
  IdentityDraft,
  IdentityState,
  KeyAuthorization,
  PublishArgs,
} from './polycentric-client/identity-manager';
export { IdentityManager } from './polycentric-client/identity-manager';
export type { IdentityUpdate } from './polycentric-client/identity-mutator';
export { IdentityMutator } from './polycentric-client/identity-mutator';
export type {
  PendingLogin,
  SignupInfo,
} from './polycentric-client/login-manager';
export { LoginManager } from './polycentric-client/login-manager';
export type { PairingSession } from './polycentric-client/pairing-session-manager';
export {
  PAIRING_SESSION_TTL_MILLIS,
  PairingSessionManager,
} from './polycentric-client/pairing-session-manager';
export { PolycentricActor } from './polycentric-client/polycentric-actor';
export { PolycentricClient } from './polycentric-client/polycentric-client';
export type {
  BuildEventArgs,
  BuiltEvent,
  CommitEventArgs,
  CreatedEvent,
  CreateEventArgs,
  IdentityDeletionResult,
  KeyPair,
  LocalBundle,
  NewBlob,
  PolycentricClientConfig,
} from './polycentric-client/types';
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
