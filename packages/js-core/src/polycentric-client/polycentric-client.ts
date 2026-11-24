import { ContentManager } from './content-manager';
import { EventService } from './event-service';
import { IdentityManager } from './identity-manager';
import { LoginManager } from './login-manager';
import { PairingSessionManager } from './pairing-session-manager';
import { PolycentricActor } from './polycentric-actor';
import type { KeyPair, LocalBundle, PolycentricClientConfig } from './types';
import type { ICryptoManager, IStorageDriver } from '../platform-interfaces';
import * as Proto from '../proto/v2';
import { StorageHandle } from '../data-store/storage-handle';
import { FileStore } from '../file-store/file-store';
import { toDigestKey } from '../utils/hex';
import { CryptoManager } from '../crypto/crypto-manager';
import { createServerJwt, DEFAULT_EXPIRY_SECONDS } from '../crypto/server-jwt';

import type { PolycentricCoreLike, EventKey } from '@polycentric/rs-core-wasm';

// `./generated` is the pure-JS bindings subpath; it exposes the Query
// class and QueryStatus enum without dragging in the wasm asset. The
// uniffi runtime that backs these (`uniffi-bindgen-react-native`) is
// externalised in webpack.config.js so consumers resolve it at runtime.
import {
  Query,
  QueryStatus,
  type QueryOpts,
} from '@polycentric/rs-core-wasm/generated';
import type { LoginId } from '../platform-interfaces/login-repository';

/**
 * PolycentricClient is the top level API for the Polycentric SDK.
 */
export class PolycentricClient {
  public readonly events = new EventService();

  public readonly loginManager = new LoginManager(this);
  public readonly contentManager = new ContentManager(this);
  public readonly identityManager = new IdentityManager(this);
  public readonly pairingSessionManager = new PairingSessionManager(this);

  public readonly core: PolycentricCoreLike;

  public currentKeyPair: KeyPair | null = null;
  /** The identity key the current key pair is actively using. Set by publishIdentity or claimIdentity. */
  public activeIdentityKey: string | null = null;
  public servers: string[] = ['http://localhost:3000'];

  public readonly cryptoManager: ICryptoManager = new CryptoManager();

  public storageHandle: StorageHandle | undefined;
  public readonly storageDriver: IStorageDriver;
  public readonly fileStore: FileStore;
  public readonly persistentStorage: boolean;
  public readonly application: Proto.Application | undefined;

  constructor(config: PolycentricClientConfig) {
    this.core = config.core;
    this.storageDriver = config.storageDriver;
    this.fileStore = new FileStore(config.filestoreDriver);
    this.persistentStorage = config.persistentStorage ?? true;
    this.application = config.application;
    if (config.seedServers && config.seedServers.length > 0) {
      this.servers = [...config.seedServers];
    }

    // Authenticate every outgoing gRPC request as the active identity. The
    // core caches each server's token and only calls back when it expires.
    this.core.setAuthTokenProvider({
      authToken: async (serverUrl: string) => {
        if (!this.currentKeyPair || !this.activeIdentityKey) {
          return undefined;
        }
        const token = await createServerJwt({
          keyPair: this.currentKeyPair,
          iss: this.activeIdentityKey,
          aud: serverUrl,
        });
        return {
          token,
          expiresAt: BigInt(
            Math.floor(Date.now() / 1000) + DEFAULT_EXPIRY_SECONDS,
          ),
        };
      },
    });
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
    // Initializate storage
    this.storageHandle = new StorageHandle({
      eventRepository: this.storageDriver.createEventRepository(),
      loginRepository: this.storageDriver.createLoginRepository(),
    });

    // Restore active login and hydrate rs-core
    await this.loginManager.restore();

    // Ensures that rs-core has an updated server list even if we have no
    // active login.
    this.refreshServers();

    // Start background task to ensure blobs are migrated.
    this.fileStore.migrate({ storage: this.storageDriver }).catch((e) => {
      console.error('migrating blobs failed:', e);
    });
  }

  /** Blob URL for each configured server, in order, for fallback. */
  blobUrls(digest: Proto.ContentDigest): string[] {
    const key = toDigestKey(digest);
    return this.servers.map((server) => `${server}/blob/${key}`);
  }

  /** First server's blob URL, or `null` if no servers are configured. */
  blobUrl(digest: Proto.ContentDigest): string | null {
    return this.blobUrls(digest)[0] ?? null;
  }

  /**
   * Proxy a remote image through each server's `/image_proxy` endpoint, in
   * order, for fallback. Used for link-preview thumbnails so the client never
   * hotlinks third-party hosts (avoids leaking reader IPs and
   * mixed-content/CORS issues).
   */
  imageProxyUrls(imageUrl: string): string[] {
    const q = encodeURIComponent(imageUrl);
    return this.servers.map((server) => `${server}/image_proxy?url=${q}`);
  }

  /** First server's image-proxy URL, or `null` if no servers are configured. */
  imageProxyUrl(imageUrl: string): string | null {
    return this.imageProxyUrls(imageUrl)[0] ?? null;
  }

  /**
   * Fetch link-preview metadata for `url` from the configured servers'
   * unfurl endpoint (`ContentService.UrlInfo`). Tries each server in turn
   * and returns the first successful `Link`; returns `null` if every server
   * fails.
   */
  async urlInfo(url: string): Promise<Proto.UrlInfoResponse | null> {
    for (const server of this.servers) {
      try {
        const bytes = await this.core.urlInfo(server, url);
        return Proto.UrlInfoResponse.fromBinary(new Uint8Array(bytes));
      } catch {
        // Try the next server.
      }
    }
    return null;
  }

  /**
   * Log out of `identity` if it is active, then delete its key pairs, events
   * and blobs from this device. Safe to call again after a failure.
   */
  async deleteLocalIdentity(identity: string): Promise<void> {
    if (this.activeIdentityKey === identity) {
      await this.loginAs(null);
    }

    const logins = await this.storage.logins.listLogins(identity);
    for (const login of logins) {
      await this.storage.logins.deleteLogin(identity, login.publicKey);
    }

    await this.storage.events.deleteAll(identity);
    await this.fileStore.deleteAll(identity);
  }

  /**
   * Copy an identity's locally persisted events and content to rs-core.
   */
  private async hydrateIdentity(identity: string): Promise<void> {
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
        contentBytes: contentBytes.slice().buffer as ArrayBuffer,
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
    queryOpts?: QueryOpts | null;
  }): Promise<Proto.EventBundle[]> {
    const sequenceGt =
      options?.sequenceGt != null ? BigInt(options.sequenceGt) : undefined;
    const sequenceLt =
      options?.sequenceLt != null ? BigInt(options.sequenceLt) : undefined;

    // `signedBy.key` is a Uint8Array view into the wire-decoded
    // message buffer (protobuf-ts uses subarray). `.buffer` would be
    // the whole message buffer, not just the key bytes — copy through
    // `.slice()` so the FFI receives exactly the public-key bytes.
    const signedBy = options?.signedBy
      ? {
          keyType: options.signedBy.keyType,
          key: options.signedBy.key.slice().buffer as ArrayBuffer,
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
        options?.queryOpts ?? undefined,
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
          key: head.signedBy.key.slice().buffer as ArrayBuffer,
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
   * Fetch a blob body by digest, trying each server in turn.
   * Returns null if none serve it.
   */
  async fetchBlobBytes(
    digest: Proto.ContentDigest,
  ): Promise<Uint8Array | null> {
    for (const url of this.blobUrls(digest)) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        return new Uint8Array(await res.arrayBuffer());
      } catch {
        // try next server
      }
    }
    return null;
  }

  /**
   * Upload a blob body to all configured servers. The server verifies
   * that `body` hashes to `blob.digest` before persisting. Rejections
   * from individual servers are logged but do not throw.
   */
  async uploadBlob(
    blob: Proto.Blob,
    body: Uint8Array,
    servers?: string[],
  ): Promise<void> {
    servers = servers ?? this.servers;

    const requestBytes = Proto.UploadBlobRequest.toBinary(
      Proto.UploadBlobRequest.create({ blob, body }),
    );

    const results = await Promise.allSettled(
      servers.map((server) =>
        this.core.uploadBlob(server, requestBytes.buffer as ArrayBuffer),
      ),
    );

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error('uploadBlob failed for a server:', result.reason);
      }
    }
  }

  /**
   * Pull the active identity's events as its other devices publish them.
   * Follows identity switches. Returns a function that stops it.
   */
  startLiveSync(): () => void {
    let unsubscribe = this.subscribeHeads();
    const resubscribe = () => {
      unsubscribe?.();
      unsubscribe = this.subscribeHeads();
    };
    this.events.onKeyPairChanged(resubscribe);
    return () => {
      this.events.offKeyPairChanged(resubscribe);
      unsubscribe?.();
    };
  }

  /** Pulls whenever the active identity's heads move. Returns `unsubscribe`. */
  private subscribeHeads(): (() => void) | undefined {
    const identity = this.activeIdentityKey;
    const keyPair = this.currentKeyPair;
    if (!identity || !keyPair) return undefined;

    return new PolycentricActor(this, identity, keyPair).subscribeHeads();
  }

  /**
   * Derive `servers` from the active identity's latest Identity document.
   * Identities that have never configured a server list keep the current
   * (seed) list.
   */
  public refreshServers(): void {
    if (this.activeIdentityKey) {
      const state = this.identityManager.resolveIdentity();
      if (state?.servers) {
        this.servers = [...state.servers];
      }
    }
    this.core.setServers(this.servers);
  }

  /**
   * Set our state to match this login and persist it as the active login.
   */
  public async loginAs(
    login: LoginId | null,
    persist: boolean = true,
  ): Promise<void> {
    // Fast-path for logging out
    if (!login) {
      if (persist) await this.storageDriver.setActiveLogin(null);
      this.core.clearAuthTokens();
      this.core.setActiveIdentity(undefined);
      this.activeIdentityKey = null;
      this.currentKeyPair = null;
      this.events.emitKeyPairChanged(null);
      return;
    }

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

    this.core.clearAuthTokens();
    this.core.setActiveIdentity(loginDetails.identity);

    this.activeIdentityKey = loginDetails.identity;
    this.currentKeyPair = {
      keyType: loginDetails.publicKey.keyType,
      privateKey: loginDetails.privateKey,
      publicKey: loginDetails.publicKey,
    };

    this.refreshServers();
    this.events.emitKeyPairChanged(this.currentKeyPair);
  }

  get currentSystem(): Proto.PublicKey {
    return this.currentKeyPair!.publicKey;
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
