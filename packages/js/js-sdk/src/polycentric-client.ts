import { sha256 } from '@noble/hashes/sha2.js';
import type {
  EventKey,
  EventPushIssues,
  PolycentricCoreLike,
  PushResult,
} from '@polycentric/js-wasm';
// `./generated` is the pure-JS bindings subpath; it exposes the Query
// class and QueryStatus enum without dragging in the wasm asset. The
// uniffi runtime that backs these (`uniffi-bindgen-react-native`) is
// externalised in webpack.config.js so consumers resolve it at runtime.
import {
  Query,
  type QueryOpts,
  QueryStatus,
} from '@polycentric/js-wasm/generated';
import { ContentManager } from './client-internal/content-manager';
import {
  EventService,
  type ServerPushResult,
} from './client-internal/event-service';
import { IdentityManager } from './client-internal/identity-manager';
import { LoginManager } from './client-internal/login-manager';
import { PairingSessionManager } from './client-internal/pairing-session-manager';
import { COLLECTION, type Collection, SyncStrategy } from './constants';
import { CryptoManager } from './crypto/crypto-manager';
import { createServerJwt, DEFAULT_EXPIRY_SECONDS } from './crypto/server-jwt';
import { StorageHandle } from './data-store/storage-handle';
import { FileStore } from './file-store/file-store';
import type { ICryptoManager } from './platform-interfaces/crypto-manager';
import type { IFileStoreDriver } from './platform-interfaces/file-store-driver';
import type { LoginId } from './platform-interfaces/login-repository';
import type { IStorageDriver } from './platform-interfaces/storage-driver';
import * as Proto from './proto/v2';
import { bytesToHex, toDigestKey } from './utils/hex';

type CoreType = PolycentricCoreLike;

/** The (collection, signer) event stream of `key`. */
const streamId = (key: Proto.EventKey): string =>
  `${key.collection}:${key.signedBy?.keyType}:${bytesToHex(key.signedBy?.key ?? new Uint8Array())}`;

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
   * `@polycentric/react-native-sdk`. Owns crypto, local stores, image
   * processing, and gRPC client transport.
   */
  core: CoreType;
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

/**
 * PolycentricClient is the top level API for the Polycentric SDK.
 */
export class PolycentricClient {
  public readonly events = new EventService();

  public readonly loginManager = new LoginManager(this);
  public readonly contentManager = new ContentManager(this);
  public readonly identityManager = new IdentityManager(this);
  public readonly pairingSessionManager = new PairingSessionManager(this);

  public readonly core: CoreType;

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
   * Ban or unban `targetIdentity` on `server`
   * (`IdentityService.SetBanStatus`). The active identity must be a
   * moderator on `server`.
   */
  async setBanStatus(
    server: string,
    targetIdentity: string,
    banned: boolean,
  ): Promise<void> {
    const body = Proto.SetBanStatusRequest.toBinary(
      Proto.SetBanStatusRequest.create({ targetIdentity, banned }),
    );

    await this.core.setBanStatus(server, body.buffer as ArrayBuffer);
  }

  /** Resolve, dismiss or reopen a report (`ModerationService.ResolveReport`). */
  async resolveReport(
    server: string,
    reportId: bigint,
    status: Proto.ReportStatus,
  ): Promise<void> {
    const body = Proto.ResolveReportRequest.toBinary(
      Proto.ResolveReportRequest.create({ reportId, status }),
    );

    await this.core.resolveReport(server, body.buffer as ArrayBuffer);
  }

  /** Erase an event from one server (`ModerationService.DeleteContent`). */
  async deleteContent(server: string, target: Proto.EventKey): Promise<void> {
    const body = Proto.DeleteContentRequest.toBinary(
      Proto.DeleteContentRequest.create({ target }),
    );

    await this.core.deleteContent(server, body.buffer as ArrayBuffer);
  }

  /**
   * The current servers, followed by every other server the active identity
   * has listed in its identity chain.
   */
  identityServerHistory(): string[] {
    const servers = new Set(this.servers);
    const identity = this.activeIdentityKey;
    if (!identity) return [...servers];

    let chain: Proto.EventBundle[] = [];

    try {
      chain = this.resolveIdentityChain(identity);
    } catch (e) {
      console.warn('identityServerHistory: no identity chain:', e);
    }

    for (const bundle of chain) {
      const contentBytes = bundle.serializedContent?.contentBytes;
      if (!contentBytes) continue;

      try {
        const body = Proto.Content.fromBinary(contentBytes).contentBody;
        if (body.oneofKind !== 'identity') continue;
        for (const url of body.identity.servers?.urls ?? []) servers.add(url);
      } catch {
        // Skip content we cannot decode.
      }
    }

    return [...servers];
  }

  /**
   * Ask every server the active identity has ever listed to delete it
   * (`IdentityService.DeleteIdentity`). Never throws for a server; each
   * outcome is returned.
   */
  async deleteRemoteIdentity(): Promise<IdentityDeletionResult[]> {
    if (!this.activeIdentityKey) throw new Error('No active identity');

    const servers = this.identityServerHistory();
    const results = await Promise.allSettled(
      servers.map((server) => this.core.deleteIdentity(server)),
    );

    return results.map((result, i): IdentityDeletionResult => {
      const server = servers[i]!;

      if (result.status === 'fulfilled') return { server, deleted: true };

      console.error(`Identity deletion failed for ${server}:`, result.reason);

      return { server, deleted: false, error: result.reason };
    });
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
   * Mark every notification of the active identity as read on each
   * configured server (`NotificationService.AcknowledgeNotifications`), up to
   * the notification `lastSeen` triggered. Per-server failures are logged
   * but do not throw.
   */
  async acknowledgeNotifications(lastSeen: Proto.EventKey): Promise<void> {
    const body = Proto.AcknowledgeNotificationsRequest.toBinary(
      Proto.AcknowledgeNotificationsRequest.create({ lastSeen }),
    );
    const results = await Promise.allSettled(
      this.servers.map((server) =>
        this.core.acknowledgeNotifications(server, body.buffer as ArrayBuffer),
      ),
    );

    for (const result of results) {
      if (result.status === 'rejected') {
        console.warn(
          'acknowledgeNotifications failed for a server:',
          result.reason,
        );
      }
    }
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
   * Helper function build an Event from a Content.
   * Uses the current keypair and current identity.
   */
  async buildEvent({
    identityKey,
    collection,
    signer,
    content,
  }: BuildEventArgs): Promise<BuiltEvent> {
    const contentBytes = Proto.Content.toBinary(content);
    const sequence = this.core.nextSequence(identityKey, collection);

    // identity_sequence must reference an identity event signed by the
    // signing key.
    const identitySequence =
      collection === COLLECTION.IDENTITY
        ? sequence
        : this.core.getIdentitySequence(
            identityKey,
            Proto.PublicKey.toBinary(signer).buffer as ArrayBuffer,
          );

    if (!identitySequence) {
      throw new Error(
        'Cannot build event: signing key has no identity event for the identity (broken pairing?)',
      );
    }

    const previousSignature = new Uint8Array(
      this.core.previousSignature(identityKey, collection),
    );
    const previousRoot = new Uint8Array(
      this.core.previousRoot(identityKey, collection),
    );

    const eventKey = Proto.EventKey.create({
      collection,
      identity: identityKey,
      signedBy: signer,
      sequence,
    });

    const event = Proto.Event.create({
      key: eventKey,
      identitySequence,
      previousSignature,
      previousRoot,
      contentDigest: this.contentManager.buildDigest(contentBytes),
      createdAt: BigInt(Date.now()),
      application: this.application,
    });

    const identityContentForVC =
      collection === COLLECTION.IDENTITY &&
      content.contentBody.oneofKind === 'identity'
        ? content.contentBody.identity
        : undefined;

    event.vectorClock = this.buildVectorClock(event, identityContentForVC);

    return { event, eventKey, contentBytes };
  }

  /**
   * Sign an event using the provided key pair.
   */
  async signEvent(
    event: Proto.Event,
    keyPair: KeyPair,
  ): Promise<Proto.SignedEvent> {
    const eventBytes = Proto.Event.toBinary(event);

    const signedEventBytes = await this.core.signEvent(
      eventBytes.buffer as ArrayBuffer,
      {
        sign: async (bytes: ArrayBuffer): Promise<ArrayBuffer> => {
          const signature = await this.crypto.sign(
            keyPair.privateKey.key,
            new Uint8Array(bytes),
            keyPair.keyType,
          );

          return signature.buffer.slice(
            signature.byteOffset,
            signature.byteOffset + signature.byteLength,
          ) as ArrayBuffer;
        },
      },
    );

    return Proto.SignedEvent.fromBinary(new Uint8Array(signedEventBytes));
  }

  /**
   * Persist a new event with its content and mirror to rs-core.
   */
  async commitEvent({
    owner,
    signedEvent,
    content,
    contentBytes,
  }: CommitEventArgs): Promise<void> {
    // Persist locally
    await this.storage.events.create(owner, signedEvent, contentBytes);

    // Copy to rs-core
    const bundle: LocalBundle = { signedEvent, contentBytes };

    this.copyBundles([bundle]);

    // Notify listeners
    this.events.emitContentCreated({ signedEvent, content });
  }

  /**
   * Create a new event under the current login.
   * Any blobs provided will be stored first, and then the event+content will be
   * persisted locally.
   * This should be used for most user content where the API fits.
   * This method handles signing, persisting locally, and mirroring to rs-core.
   * Does not sync to remote servers.
   * Throws on failure.
   */
  async createEvent({
    collection,
    content,
    blobs,
  }: CreateEventArgs): Promise<CreatedEvent> {
    // Snapshot the current login at the start
    const identityKey = this.activeIdentityKey;
    const keyPair = this.currentKeyPair;

    if (!identityKey || !keyPair) {
      throw new Error('Must be logged in to create events.');
    }

    // Derive event and serialized content
    const { event, eventKey, contentBytes } = await this.buildEvent({
      identityKey,
      collection,
      signer: keyPair.publicKey,
      content,
    });

    // Sign event
    const signedEvent = await this.signEvent(event, keyPair);

    // Store blobs
    if (blobs) {
      for (const { digest, bytes } of blobs) {
        await this.fileStore.put(identityKey, digest, bytes);
      }
    }

    // Persist event and content locally
    // This event can be considered canonical after this succeeds
    await this.commitEvent({
      owner: identityKey,
      signedEvent,
      content,
      contentBytes,
    });

    // Expose all relevant objects to caller
    return {
      signedEvent,
      event,
      eventKey,
      signer: keyPair.publicKey,
      eventBytes: signedEvent.eventBytes,
      content,
      contentBytes,
      blobs: blobs ?? [],
    };
  }

  /**
   * Build a vector clock for a single collection within an identity.
   *
   * Delegates to the Rust core, which resolves the referenced identity
   * document from its local content store and computes the clock.
   * Requires the identity event and its content to already have been
   * copied into the core via `copy_events` / `copy_contents`.
   */
  buildVectorClock(
    event: Proto.Event,
    identityContent?: Proto.Identity,
  ): Proto.VectorClock {
    const clockBytes = this.core.buildVectorClock(
      event.key!.identity,
      event.key!.collection,
      event.identitySequence,
      Proto.PublicKey.toBinary(event.key!.signedBy!).buffer as ArrayBuffer,
      event.key!.sequence,
      identityContent
        ? (Proto.Identity.toBinary(identityContent).buffer as ArrayBuffer)
        : undefined,
    );

    return Proto.VectorClock.fromBinary(new Uint8Array(clockBytes));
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
   * Identities the active identity blocks, derived from local block events.
   */
  blockedIdentities(): string[] {
    return this.core.blockedIdentities();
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
   * Set (overwrite) the push subscriptions of `target` on each of the push
   * servers in `servers` listen for notifications for the active identity.
   */
  async setDevicePushSubscriptions(
    servers: string[],
    target: Proto.PushTarget,
  ): Promise<void> {
    const keyPair = this.currentKeyPair;
    const identity = this.activeIdentityKey;

    if (!keyPair || !identity) {
      throw new Error(
        'setDevicePushSubscriptions requires an active identity and key pair',
      );
    }

    // Assemble and send out each request
    const results = await Promise.allSettled(
      servers.map(async (server) => {
        const jwt = await createServerJwt({
          keyPair,
          iss: identity,
          aud: server,
          // Use a short expiration time since this token is only used for
          // this one request.
          expirySeconds: 5 * 60,
        });

        const requestBytes = Proto.SetDevicePushSubscriptionsRequest.toBinary(
          Proto.SetDevicePushSubscriptionsRequest.create({
            pushTarget: target,
            subscriptions: [{ jwt }],
          }),
        );

        await this.core.setDevicePushSubscriptions(
          server,
          requestBytes.buffer as ArrayBuffer,
        );
      }),
    );

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error(
          'setDevicePushSubscriptions failed for a server:',
          result.reason,
        );
      }
    }
  }

  /**
   * Remove every push subscription of `target` on each of the push servers
   * in `servers`. Per-server failures are logged but do not throw.
   */
  async clearDevicePushSubscriptions(
    servers: string[],
    target: Proto.PushTarget,
  ): Promise<void> {
    const requestBytes = Proto.SetDevicePushSubscriptionsRequest.toBinary(
      Proto.SetDevicePushSubscriptionsRequest.create({
        pushTarget: target,
        subscriptions: [],
      }),
    );

    const results = await Promise.allSettled(
      servers.map((server) =>
        this.core.setDevicePushSubscriptions(
          server,
          requestBytes.buffer as ArrayBuffer,
        ),
      ),
    );

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error(
          'clearDevicePushSubscriptions failed for a server:',
          result.reason,
        );
      }
    }
  }

  /**
   * Hash `bytes` and save to the local filestore. Returns the matching
   * `Blob` proto. Does not upload to servers.
   */
  async commitBlob(bytes: Uint8Array, mimeType: string): Promise<Proto.Blob> {
    const identity = this.activeIdentityKey;
    if (!identity) throw new Error('No active identity');

    const digest: Proto.ContentDigest = {
      type: Proto.ContentDigestType.SHA256,
      value: sha256(bytes),
    };

    await this.fileStore.put(identity, digest, bytes);

    return Proto.Blob.create({
      digest,
      mimeType,
      size: BigInt(bytes.length),
    });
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
   * Pull signed events for the active identity from all configured servers
   * and persist new ones locally. Existing events/content are not overwritten.
   * Emits `pulled` if any new events were persisted, or with `after` if any
   * events came back (another tab may have stored them already).
   *
   * @param after Heads to pull past instead of the stored ones.
   * @returns The number of events returned from servers
   */
  private async pull(
    partial: boolean,
    after?: Proto.EventKey[],
  ): Promise<number> {
    if (!this.activeIdentityKey) throw new Error('No active identity');

    const identity = this.activeIdentityKey;

    // Only filter by heads when doing a partial pull or `after` was specified.
    let heads: Proto.EventKey[] | undefined = after;

    if (partial && !heads) {
      // Partial pulls will skip events at or before each event stream head.
      // Find each head event and then map it to the filter format.
      heads = await this.storage.events.getHeads(identity);
    }

    // Fetch new bundles from server
    const bundles = await this.listEvents({
      identity,
      heads,
    });

    // Save events/content and collect the blobs referenced
    let blobs: Proto.Blob[] = [];

    for (const bundle of bundles) {
      try {
        // Skip events that don't belong to the identity we are syncing.
        const eventBytes = bundle.signedEvent?.eventBytes;
        if (!eventBytes) continue;

        const eventIdentity = Proto.Event.fromBinary(eventBytes).key?.identity;

        if (eventIdentity !== identity) {
          console.warn('pull: skipping event for another identity');
          continue;
        }

        // Save event/content
        await this.saveBundle(identity, bundle);

        // Discover referenced blobs
        const contentBytes = bundle.serializedContent?.contentBytes;
        if (!contentBytes) continue;

        const content = Proto.Content.fromBinary(contentBytes);

        blobs.push(...ContentManager.collectBlobs(content));
      } catch (e) {
        console.warn('pull: saving bundle failed:', e);
      }
    }

    // Remove duplicate blobs
    const blobMap: Map<string, Proto.Blob> = new Map();

    for (const blob of blobs) {
      if (!blob.digest) continue;
      blobMap.set(toDigestKey(blob.digest), blob);
    }

    blobs = [...blobMap.values()];

    // Catch any of our own referenced blobs so they persist locally
    await this.contentManager.pullBlobs(identity, blobs);

    if (bundles.length > 0) {
      this.events.emitPulled(identity);
    }

    return bundles.length;
  }

  /**
   * Persist each event bundle in order.
   * Throws on the first malformed bundle or failed write.
   */
  async saveBundles(
    owner: string,
    bundles: Proto.EventBundle[],
  ): Promise<void> {
    for (const bundle of bundles) {
      await this.saveBundle(owner, bundle);
    }
  }

  /**
   * Try persisting this event bundle.
   * Throws if anything goes wrong.
   */
  async saveBundle(owner: string, bundle: Proto.EventBundle): Promise<void> {
    const signedEvent = bundle.signedEvent;
    if (!signedEvent) throw new Error('Bundle is missing signedEvent');

    // Validation of the event's signature and content's digest is done in the
    // event store now.
    // TODO: consider moving back to syncing logic?
    const contentBytes = bundle.serializedContent?.contentBytes;

    await this.storage.events.persist(owner, signedEvent, contentBytes);
  }

  /** Used for syncing */
  private getPullFn(strategy: SyncStrategy): () => Promise<number> {
    switch (strategy) {
      case SyncStrategy.FULL:
      case SyncStrategy.FULL_PULL:
        return () => this.pull(false);
      case SyncStrategy.PARTIAL:
      case SyncStrategy.PARTIAL_PULL:
        return () => this.pull(true);
      case SyncStrategy.FULL_PUSH:
      case SyncStrategy.PARTIAL_PUSH:
        return async () => 0;
    }
  }

  /** Used for syncing. Returns null for strategies that don't push. */
  private getPushFn(
    strategy: SyncStrategy,
    identity: string,
  ): ((server: string) => Promise<PushResult | undefined>) | null {
    switch (strategy) {
      case SyncStrategy.FULL:
      case SyncStrategy.FULL_PUSH:
        return (server) => this.core.pushLocalEvents(identity, server, false);
      case SyncStrategy.PARTIAL:
      case SyncStrategy.PARTIAL_PUSH:
        return (server) => this.core.pushLocalEvents(identity, server, true);
      case SyncStrategy.FULL_PULL:
      case SyncStrategy.PARTIAL_PULL:
        return null;
    }
  }

  /**
   * Sync events for the active identity between this client and
   * the remote servers. Throws only if the pull fails. Per-server push
   * outcomes, including events the servers responded with errors/warnings
   * for, are emitted as `pushResults` on {@link events}.
   * @returns The number of events pulled
   */
  async sync(strategy?: SyncStrategy): Promise<number> {
    const identity = this.activeIdentityKey;
    if (!identity) return 0;

    strategy = strategy ?? SyncStrategy.PARTIAL;

    const pullFn = this.getPullFn(strategy);
    const pushFn = this.getPushFn(strategy, identity);

    // Pull concurrently with pushing new events and blobs
    const pullTask = pullFn();

    // Push new events and blobs to servers
    const servers = this.servers;
    const pushTasks = (pushFn ? servers : []).map(
      async (server): Promise<EventPushIssues[]> => {
        const result = await pushFn?.(server);
        if (!result) return [];

        for (const issues of result.eventIssues) {
          // React Native's logs will serialize to JSON, and will throw on the key's bigint sequence
          // type. To avoid, we string interpolate first.
          const { collection, sequence } = issues.key;
          const at = `${server} collection ${collection} sequence ${sequence}`;

          if (issues.errors.length > 0) {
            console.error(
              `Error from event push (${at}): ${issues.errors.join('; ')}`,
            );
          } else {
            console.warn(
              `Warning from event push (${at}): ${issues.warnings.join('; ')}`,
            );
          }
        }

        const response = Proto.PutEventsResponse.fromBinary(
          new Uint8Array(result.response),
        );

        await Promise.allSettled(
          response.requestedBlobs.map(async (blob) => {
            if (!blob.digest) return;

            const blobData = await this.fileStore.get(identity, blob.digest);
            if (!blobData) return;

            await this.uploadBlob(blob, blobData, [server]);
          }),
        );

        return result.eventIssues;
      },
    );

    const [pullResult, ...pushResults] = await Promise.allSettled([
      pullTask,
      ...pushTasks,
    ]);

    if (pushFn) {
      this.events.emitPushResults(
        pushResults.map((result, i): ServerPushResult => {
          const server = servers[i];

          if (result.status === 'fulfilled') {
            return { identity, server, eventIssues: result.value };
          }

          console.error('Sync failed for a server:', result.reason);

          return { identity, server, eventIssues: [], error: result.reason };
        }),
      );
    }

    if (pullResult.status === 'fulfilled') {
      return pullResult.value;
    } else {
      throw pullResult.reason;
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
    if (!identity) return undefined;

    // One pull at a time, plus one if heads arrive during it.
    let pulling = false;
    let again = false;
    const pull = async () => {
      if (pulling) {
        again = true;
        return;
      }

      pulling = true;

      try {
        do {
          again = false;

          if (this.activeIdentityKey !== identity) return;

          await this.localHeads(identity)
            .then((heads) => this.pull(true, heads))
            .catch((err) => {
              console.warn('Live sync pull failed:', err);
            });
        } while (again);
      } finally {
        pulling = false;
      }
    };

    const subscription = this.core
      .fetchQuery(['heads', identity], new Query.SubscribeHeads({}), undefined)
      .subscribe({
        next: (result) => {
          if (!result.data) return;

          const remote = Proto.ListHeadsResponse.fromBinary(
            new Uint8Array(result.data),
          ).heads;

          void this.isBehind(identity, remote)
            .then((behind) => {
              if (behind) void pull();
            })
            .catch((err) => {
              console.warn('Live sync heads check failed:', err);
            });
        },
        // The core reconnects by itself.
        error: () => {},
        complete: () => {},
      });

    return () => subscription.unsubscribe();
  }

  /**
   * For each event stream, resolve the minimum sequence number known by
   * rs-core and our local storage.
   * This way, we don't create any gaps in either while pulling.
   */
  private async localHeads(identity: string): Promise<Proto.EventKey[]> {
    const storedHeads = await this.storage.events.getHeads(identity);

    // Map a stream to a head
    const stored: Map<string, Proto.EventKey> = new Map(
      storedHeads.map((key) => [streamId(key), key]),
    );

    const cachedHeads = Proto.ListHeadsResponse.fromBinary(
      new Uint8Array(this.core.localHeads(identity)),
    ).heads;

    // Resolve the minimum sequence number for each stream.
    // Omit the head entirely to pull in all events from that stream if either
    // source has no head for that stream.
    const resolvedHeads: Proto.EventKey[] = [];

    for (const cached of cachedHeads) {
      const persisted = stored.get(streamId(cached));
      if (!persisted) continue;

      const resolved =
        persisted.sequence < cached.sequence ? persisted : cached;

      resolvedHeads.push(resolved);
    }

    return resolvedHeads;
  }

  /** Whether any of `remote` is ahead of the local heads of `identity`. */
  private async isBehind(
    identity: string,
    remote: Proto.EventKey[],
  ): Promise<boolean> {
    const localHeads = await this.localHeads(identity);
    const localMap: Map<string, bigint> = new Map(
      localHeads.map((key) => [streamId(key), key.sequence]),
    );

    return remote.some(
      (head) => (localMap.get(streamId(head)) ?? -1n) < head.sequence,
    );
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
