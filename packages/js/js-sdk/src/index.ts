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
export type { Repositories } from './data-store';
export {
  EventStore,
  LoginStore,
  StorageHandle,
} from './data-store';
export * from './errors';
export * as Errors from './errors';
export { FileStore } from './file-store';
export { MemoryFileStoreDriver, MemoryStorageDriver } from './memory-storage';
export type * from './platform-interfaces';
export type {
  ContentStatus,
  EventKey,
  EventRepositoryErrorCode,
  EventRow,
} from './platform-interfaces/event-repository';
export { EventRepositoryError } from './platform-interfaces/event-repository';
export {
  FileStoreError,
  MAX_PATH_BYTES,
  MAX_SEGMENT_BYTES,
} from './platform-interfaces/file-store-driver';
export type {
  LoginDetails,
  LoginId,
  LoginOverview,
  LoginRepositoryErrorCode,
  LoginStatus,
  PrivateKeyLocation,
} from './platform-interfaces/login-repository';
export { LoginRepositoryError } from './platform-interfaces/login-repository';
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
export * from './utils';
export { bytesEqual } from './utils/bytes';
export { bytesToHex, hexToBytes, toDigestKey } from './utils/hex';
