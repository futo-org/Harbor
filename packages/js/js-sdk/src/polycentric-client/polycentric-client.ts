import type { EventKey, PolycentricCoreLike } from '@polycentric/js-wasm';
// `./generated` is the pure-JS bindings subpath; it exposes the Query
// class and QueryStatus enum without dragging in the wasm asset. The
// uniffi runtime that backs these (`uniffi-bindgen-react-native`) is
// externalised in webpack.config.js so consumers resolve it at runtime.
import {
  Query,
  type QueryOpts,
  QueryStatus,
} from '@polycentric/js-wasm/generated';
import { CryptoManager } from '../crypto/crypto-manager';
import { StorageHandle } from '../data-store/storage-handle';
import { FileStore } from '../file-store/file-store';
import type { ICryptoManager } from '../platform-interfaces/crypto-manager';
import type { LoginId } from '../platform-interfaces/login-repository';
import type { ISecureStorage } from '../platform-interfaces/secure-storage';
import type { IStorageDriver } from '../platform-interfaces/storage-driver';
import * as Proto from '../proto/v2';
import { toArrayBuffer } from '../utils/bytes';
import { toDigestKey } from '../utils/hex';
import { ContentManager } from './content-manager';
import { EventService } from './event-service';
import { IdentityManager } from './identity-manager';
import { LoginManager } from './login-manager';
import { PairingSessionManager } from './pairing-session-manager';
import { PolycentricActor, toFfiLogin } from './polycentric-actor';
import type { KeyPair, LocalBundle, PolycentricClientConfig } from './types';

/**
 * PolycentricClient is the top level API for the Polycentric SDK.
 */
export class PolycentricClient {
  public readonly events = new EventService();

  public readonly loginManager = new LoginManager(this);
  public readonly contentManager = new ContentManager(this);
  public readonly identityManager = new IdentityManager(this);
  public readonly pairingSessionManager = new PairingSessionManager(this);
  public readonly cryptoManager: ICryptoManager = new CryptoManager();

  public readonly core: PolycentricCoreLike;
  public readonly seedServers: string[];

  public storageHandle: StorageHandle | undefined;
  public readonly storageDriver: IStorageDriver;
  public readonly fileStore: FileStore;
  public readonly secureStorage: ISecureStorage | undefined;
  public readonly persistentStorage: boolean;
  public readonly application: Proto.Application | undefined;

  /** The actor for the active login. */
  public currentActor: PolycentricActor | null = null;

  constructor(config: PolycentricClientConfig) {
    this.core = config.core;
    this.storageDriver = config.storageDriver;
    this.fileStore = new FileStore(config.filestoreDriver);
    this.secureStorage = config.secureStorage;
    this.persistentStorage = config.persistentStorage ?? true;
    this.application = config.application;
    this.core.setApplicationId(config.application?.id);
    this.core.setApplicationVersion(config.application?.version);
    this.seedServers = config.seedServers?.length
      ? [...config.seedServers]
      : ['http://localhost:3000'];
  }

  /** Set the `traceparent` sent with gRPC requests, or `undefined` for one per request. */
  public setTraceparent(traceparent: string | undefined): void {
    this.core.setTraceparent(traceparent);
  }

  public static async create(
    config: PolycentricClientConfig,
  ): Promise<PolycentricClient> {
    const client = new PolycentricClient(config);
    await client.initialize();
    return client;
  }

  private async initialize() {
    // Initialize storage.
    this.storageHandle = new StorageHandle({
      eventRepository: this.storageDriver.createEventRepository(),
      loginRepository: this.storageDriver.createLoginRepository(),
      secureStorage: this.secureStorage,
    });

    // Copy existing inline private keys to secure storage.
    await this.storageHandle.logins.migrateKeyPairs().catch((e) => {
      console.error('migrating key pairs to secure storage failed:', e);
    });

    // Restore active login and hydrate rs-core.
    await this.loginManager.restore();

    // Load all local identities and refresh login statuses in the background.
    this.refreshLocalIdentities().catch((e) => {
      console.error('refreshing local identities failed:', e);
    });

    // Start background task to ensure blobs are migrated.
    this.fileStore.migrate({ storage: this.storageDriver }).catch((e) => {
      console.error('migrating blobs failed:', e);
    });

    // Start background task to clean up any leftover data from past logins.
    void this.sweep((e) => console.error('sweeping failed:', e));
  }

  /**
   * Create a new actor for this client with the identity and key pair given.
   */
  createActor(identity: string, keyPair: KeyPair): PolycentricActor {
    return PolycentricActor.create(this, identity, keyPair);
  }

  /** URL of the blob with `digest` on `server`. */
  blobUrl(server: string, digest: Proto.ContentDigest): string {
    return `${server}/blob/${toDigestKey(digest)}`;
  }

  /** URL to serve the external image at `imageUrl` through `server`. */
  imageProxyUrl(server: string, imageUrl: string): string {
    return `${server}/image_proxy?url=${encodeURIComponent(imageUrl)}`;
  }

  /**
   * Resolve the preferred list of servers to use.
   * This means the actor's servers when present, and our seed servers otherwise.
   */
  resolveServersFor(actor: PolycentricActor | null | undefined): string[] {
    if (actor) {
      return [...actor.servers];
    } else {
      return [...this.seedServers];
    }
  }

  /**
   * Delete all of an identities key pairs, events, and blobs from this device.
   * Legacy blobs are deleted as well.
   * Sets the persisted login to something other than `identity` if needed.
   */
  async deleteLocalIdentity(identity: string): Promise<void> {
    if (this.currentActor?.identity === identity) {
      await this.storageDriver.setActiveLogin(null);
    }

    const logins = await this.storage.logins.listLogins(identity);
    for (const login of logins) {
      this.core.unregisterMinter(toFfiLogin(identity, login.publicKey));
      await this.storage.logins.deleteLogin(identity, login.publicKey);
    }

    // Fall back to an existing local login if we can.
    const remainingLogins = await this.storage.logins.listLogins();
    const liveLogins = remainingLogins.filter(
      (login) =>
        login.status === 'liveRotationKey' || login.status === 'liveSigningKey',
    );

    if (liveLogins.length > 0 && this.currentActor?.identity === identity) {
      // Copy the fields we need so that we don't store the other fields as well
      const { identity, publicKey } = liveLogins[0];
      await this.storageDriver.setActiveLogin({ identity, publicKey });
    }

    // Delete legacy blobs and run a sweep to clean up the local data we have
    // for this identity.
    await this.fileStore.deleteAllLegacy();
    await this.sweep((e) => {
      throw e;
    });
  }

  /**
   * Clean up any local client data that belongs to an owner that we no longer
   * intend to persist on this device.
   * `onError()` is run for each step that fails.
   */
  async sweep(onError: (error: unknown) => void): Promise<void> {
    try {
      await this.storage.logins.sweepLogins();
    } catch (error) {
      onError(error);
    }

    try {
      await this.storageDriver.sweepEvents();
    } catch (error) {
      onError(error);
    }

    try {
      await this.fileStore.sweep(async () => {
        const logins = await this.storage.logins.listLogins();
        return new Set(logins.map((login) => login.identity));
      });
    } catch (error) {
      onError(error);
    }
  }

  /**
   * Copy an identity's locally persisted events and content to rs-core.
   */
  async hydrateIdentity(identity: string): Promise<void> {
    const localEvents = await this.storage.events.getAll(identity);

    const bundles: LocalBundle[] = localEvents.map(
      ({ eventBytes, eventSignature, contentBytes }) => {
        const signedEvent = Proto.SignedEvent.create({
          eventBytes,
          signature: eventSignature,
        });

        return { signedEvent, contentBytes };
      },
    );

    this.copyBundles(bundles);
  }

  /**
   * Copy the identity and profile events of every local identity to rs-core,
   * then use them to update the login statuses.
   * Errors from copying events are thrown.
   * Errors from updating a login status are logged.
   */
  async refreshLocalIdentities(): Promise<void> {
    const rows = await this.storage.events.getProfiles();

    const bundles: LocalBundle[] = rows.map(
      ({ eventBytes, eventSignature, contentBytes }) => ({
        signedEvent: Proto.SignedEvent.create({
          eventBytes,
          signature: eventSignature,
        }),
        contentBytes,
      }),
    );

    this.copyBundles(bundles);

    await this.loginManager.refreshLoginStatuses();
  }

  /**
   * Copy the events and content provided to rs-core.
   * TODO: Add rs-core API to do this in one step instead of splitting them out.
   */
  copyBundles(bundles: LocalBundle[]): void {
    const events: ArrayBuffer[] = [];
    const contents: { digestBytes: ArrayBuffer; contentBytes: ArrayBuffer }[] =
      [];

    for (const { signedEvent, contentBytes } of bundles) {
      let digest: Proto.ContentDigest;
      try {
        const event = Proto.Event.fromBinary(signedEvent.eventBytes);
        if (!event.contentDigest) continue;
        digest = event.contentDigest;
      } catch {
        continue;
      }

      events.push(
        Proto.SignedEvent.toBinary(signedEvent).buffer as ArrayBuffer,
      );

      if (!contentBytes) continue;

      contents.push({
        digestBytes: Proto.ContentDigest.toBinary(digest).buffer as ArrayBuffer,
        contentBytes: toArrayBuffer(contentBytes),
      });
    }

    this.core.copyContents(contents);
    this.core.copyEvents(events);
  }

  /**
   * Generic query wrapper around `core.listEvents`. Subscribes to the
   * fan-out observable, accumulates `event_bundles` from each
   * per-server emission, and resolves once the observable completes.
   * Does not persist — callers decide what to do with the response.
   */
  async listEvents(options: {
    limit?: number | null;
    identity: string;
    collection?: number | null;
    signedBy?: Proto.PublicKey | null;
    /** Exclusive lower bound on EventKey.sequence. */
    sequenceGt?: number | bigint | null;
    /** Exclusive upper bound on EventKey.sequence. */
    sequenceLt?: number | bigint | null;
    heads?: Proto.EventKey[] | null;
    queryKey?: string[] | null;
    queryOpts: QueryOpts;
  }): Promise<Proto.EventBundle[]> {
    const sequenceGt =
      options?.sequenceGt != null ? BigInt(options.sequenceGt) : undefined;
    const sequenceLt =
      options?.sequenceLt != null ? BigInt(options.sequenceLt) : undefined;

    // `signedBy.key` may be a view into a larger buffer,
    // so we should copy it here.
    const signedBy = options?.signedBy
      ? {
          keyType: options.signedBy.keyType,
          key: toArrayBuffer(options.signedBy.key),
        }
      : undefined;

    const heads = this.getFilterHeads(options?.heads ?? []);

    return new Promise<Proto.EventBundle[]>((resolve, reject) => {
      const observable = this.core.fetchQuery(
        options?.queryKey ?? undefined,
        new Query.ListEvents({
          size: options?.limit ?? undefined,
          identity: options.identity,
          collection: options?.collection ?? undefined,
          signedBy,
          sequenceGt,
          sequenceLt,
          heads,
        }),
        options.queryOpts,
      );

      // Most up-to-date emission from the query.
      let latest: ArrayBuffer | undefined;

      // Error to return if we get no success responses but at least one error.
      let firstError: string | undefined;

      // It's possible for the query to complete before or after `subscribe()`
      // returns.
      // We need some extra tracking to manage the subscription's lifetime.
      let settled = false;
      let subscription: ReturnType<typeof observable.subscribe> | undefined;
      const settle = () => {
        // Manage subscription lifetime
        settled = true;
        subscription?.unsubscribe();

        // Finalize the promise
        if (latest) {
          try {
            const response = Proto.ListEventsResponse.fromBinary(
              new Uint8Array(latest),
            );
            resolve(response.eventBundles);
          } catch (e) {
            reject(e);
          }
        } else if (firstError) {
          reject(new Error(firstError));
        } else {
          resolve([]);
        }
      };

      subscription = observable.subscribe({
        next: (result) => {
          if (settled) return;

          if (result.data) {
            latest = result.data;

            // Resolve if the query is no longer loading
            if (result.status === QueryStatus.Success) {
              settle();
            }
          }
        },

        error: (message: string) => {
          if (settled) return;
          if (!firstError) firstError = message;
        },

        complete: () => {
          if (settled) return;
          settle();
        },
      });

      if (settled) subscription.unsubscribe();
    });
  }

  /** Convert to FFI types */
  private getFilterHeads(heads: Proto.EventKey[]): EventKey[] {
    const out: EventKey[] = [];

    for (const head of heads) {
      if (!head.signedBy) continue;

      out.push({
        collection: head.collection,
        identity: head.identity,
        signedBy: {
          keyType: head.signedBy.keyType,
          key: toArrayBuffer(head.signedBy.key),
        },
        sequence: head.sequence,
      });
    }

    return out;
  }

  /**
   * Return non-deleted event bundles for an `(identity, collection)` stream
   * from the local core. Tombstone CRDT is applied by the core: any event
   * targeted by a `Delete` content in the same collection is excluded.
   * Content-type filtering is left to the caller.
   *
   * Requires the core to be hydrated — e.g. client initialization (which
   * replays from local storage) and optionally `sync()` to pull new events
   * from servers.
   */
  listValidEvents(identity: string, collection: number): Proto.EventBundle[] {
    const bytes = this.core.listValidEvents(identity, collection);
    return Proto.ListEventsResponse.fromBinary(new Uint8Array(bytes))
      .eventBundles;
  }

  /**
   * The canonical identity chain for `identity` as bundles.
   */
  resolveIdentityChain(identity: string): Proto.EventBundle[] {
    const bytes = this.core.resolveIdentityChain(identity);
    const response = Proto.ListEventsResponse.fromBinary(new Uint8Array(bytes));
    return response.eventBundles;
  }

  /**
   * Fetch a blob body by digest, trying each of `servers` in turn.
   * Returns null if none serve it.
   */
  async fetchBlobBytes(
    servers: string[],
    digest: Proto.ContentDigest,
  ): Promise<Uint8Array | null> {
    const urls = servers.map((server) => this.blobUrl(server, digest));

    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        return new Uint8Array(await res.arrayBuffer());
      } catch {
        // Swallow error and try next server instead.
      }
    }
    return null;
  }

  /**
   * Fetch link-preview metadata for `url` from the unfurl endpoint
   * (`ContentService.UrlInfo`) of `servers`, unauthenticated so it works
   * while logged out. Tries each server in turn and returns the first
   * successful response; returns `null` if every server fails.
   */
  async urlInfo(
    url: string,
    servers: string[],
  ): Promise<Proto.UrlInfoResponse | null> {
    for (const server of servers) {
      try {
        const bytes = await this.core.urlInfo(server, url, undefined);
        return Proto.UrlInfoResponse.fromBinary(new Uint8Array(bytes));
      } catch {
        // Swallow error and try the next server.
      }
    }
    return null;
  }

  /**
   * Pull the active identity's events as its other devices publish them.
   * Follows identity switches. Returns a function that stops it.
   */
  startLiveSync(): () => void {
    let unsubscribe = this.currentActor?.subscribeHeads();
    const resubscribe = () => {
      unsubscribe?.();
      unsubscribe = this.currentActor?.subscribeHeads();
    };
    this.events.onActorChanged(resubscribe);
    return () => {
      this.events.offActorChanged(resubscribe);
      unsubscribe?.();
    };
  }

  /**
   * Set our state to match this login and persist it as the active login.
   */
  public async loginAs(
    as: LoginId | PolycentricActor | null,
    persist: boolean = true,
  ): Promise<void> {
    // Fast-path for logging out
    if (!as) {
      if (persist) await this.storageDriver.setActiveLogin(null);
      this.currentActor = null;
      this.events.emitActorChanged(null);
      return;
    }

    const login: LoginId =
      as instanceof PolycentricActor
        ? { identity: as.identity, publicKey: as.keyPair.publicKey }
        : as;

    // Fetch the login details
    const loginDetails = await this.storage.logins.getLoginDetails(
      login.identity,
      login.publicKey,
    );
    if (!loginDetails) throw new Error('Login not found.');

    // Copy new login's local events to rs-core
    await this.hydrateIdentity(loginDetails.identity);

    // Switch active login
    if (persist) await this.storageDriver.setActiveLogin(login);

    let actor: PolycentricActor;
    if (as instanceof PolycentricActor) {
      actor = as;
      actor.refreshServers();
    } else {
      actor = this.createActor(loginDetails.identity, {
        keyType: loginDetails.publicKey.keyType,
        privateKey: loginDetails.privateKey,
        publicKey: loginDetails.publicKey,
      });
    }

    this.currentActor = actor;

    this.events.emitActorChanged(actor);
  }

  get crypto(): ICryptoManager {
    if (!this.cryptoManager) {
      throw new Error('Crypto manager not initialized');
    }
    return this.cryptoManager;
  }

  get storage(): StorageHandle {
    if (!this.storageHandle) {
      throw new Error('Storage handle not initialized');
    }
    return this.storageHandle;
  }
}
