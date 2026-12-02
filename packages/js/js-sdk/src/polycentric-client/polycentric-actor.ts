import { ContentManager } from './content-manager';
import { IdentityMutator } from './identity-mutator';
import type { ServerPushResult } from './event-service';
import type { PolycentricClient } from './polycentric-client';
import type {
  BuildEventArgs,
  BuiltEvent,
  CommitEventArgs,
  CreateEventArgs,
  CreatedEvent,
  IdentityDeletionResult,
  KeyPair,
  LocalBundle,
} from './types';
import { COLLECTION, SyncStrategy } from '../constants';
import { sha256 } from '@noble/hashes/sha2.js';
import * as Proto from '../proto/v2';
import { bytesToHex, toDigestKey } from '../utils/hex';
import { createServerJwt, DEFAULT_EXPIRY_SECONDS } from '../crypto/server-jwt';

import type { EventPushIssues, Login, PushResult } from '@polycentric/js-wasm';
import { Query } from '@polycentric/js-wasm/generated';

/**
 * Performs actions on behalf of its snapshotted identity using
 * the snapshotted key pair.
 */
export class PolycentricActor {
  /**
   * Cached server list for this actor's identity.
   * Try to keep this up to date and use it for RPCs.
   */
  public servers: string[];

  /** The login passed to rs-core to authenticate as this actor. */
  public readonly login: Login;

  /** Publishes new events to this actor's identity chain. */
  public readonly identityMutator: IdentityMutator;

  /**
   * Create a new actor with its fields set as specified by the args.
   * Most callers should obtain an actor instance from the polycentric client
   * instead of calling this directly.
   */
  constructor(
    public readonly client: PolycentricClient,
    public readonly identity: string,
    public readonly keyPair: KeyPair,
    servers: string[],
  ) {
    this.servers = servers;
    this.login = toFfiLogin(identity, keyPair.publicKey);
    this.identityMutator = new IdentityMutator(this);
  }

  /**
   * Most callers should obtain an actor instance from the polycentric client
   * instead of calling this directly.
   */
  static create(
    client: PolycentricClient,
    identity: string,
    keyPair: KeyPair,
  ): PolycentricActor {
    const actor = new PolycentricActor(
      client,
      identity,
      keyPair,
      PolycentricActor.resolveServers(client, identity),
    );

    // Ensure that rs-core can mint JWTs for this actor.
    client.core.registerMinter(actor.login, {
      mint: async (serverUrl: string) => {
        const token = await createServerJwt({
          keyPair,
          iss: identity,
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

    return actor;
  }

  /**
   * Refresh the actor's server list with the latest value.
   */
  refreshServers(): void {
    this.servers = PolycentricActor.resolveServers(this.client, this.identity);
  }

  /**
   * Resolve the server list of `identity` using the client's seed servers and
   * our latest identity state.
   */
  private static resolveServers(
    client: PolycentricClient,
    identity: string,
  ): string[] {
    const state = client.identityManager.resolveIdentity(identity);
    return state?.servers ? [...state.servers] : [...client.seedServers];
  }

  /**
   * Fetch link-preview metadata for `url` from this identity's servers'
   * unfurl endpoint (`ContentService.UrlInfo`). Tries each server in turn
   * and returns the first successful `Link`; returns `null` if every server
   * fails.
   */
  async urlInfo(url: string): Promise<Proto.UrlInfoResponse | null> {
    for (const server of this.servers) {
      try {
        const bytes = await this.client.core.urlInfo(server, url, this.login);
        return Proto.UrlInfoResponse.fromBinary(new Uint8Array(bytes));
      } catch {
        // Swallow error and try the next server.
      }
    }
    return null;
  }

  /**
   * Upload a blob body to `servers` (defaults to this identity's servers).
   * The server verifies that `body` hashes to `blob.digest` before
   * persisting. Rejections from individual servers are logged but do not
   * throw.
   */
  async uploadBlob(
    blob: Proto.Blob,
    body: Uint8Array,
    servers: string[] = this.servers,
  ): Promise<void> {
    const requestBytes = Proto.UploadBlobRequest.toBinary(
      Proto.UploadBlobRequest.create({ blob, body }),
    );

    const results = await Promise.allSettled(
      servers.map((server) =>
        this.client.core.uploadBlob(
          server,
          requestBytes.buffer as ArrayBuffer,
          this.login,
        ),
      ),
    );

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error('uploadBlob failed for a server:', result.reason);
      }
    }
  }

  /**
   * Ban or unban `targetIdentity` on `server`
   * (`IdentityService.SetBanStatus`). This identity must be a moderator on
   * `server`.
   */
  async setBanStatus(
    server: string,
    targetIdentity: string,
    banned: boolean,
  ): Promise<void> {
    const body = Proto.SetBanStatusRequest.toBinary(
      Proto.SetBanStatusRequest.create({ targetIdentity, banned }),
    );
    await this.client.core.setBanStatus(
      server,
      body.buffer as ArrayBuffer,
      this.login,
    );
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
    await this.client.core.resolveReport(
      server,
      body.buffer as ArrayBuffer,
      this.login,
    );
  }

  /** Erase an event from one server (`ModerationService.DeleteContent`). */
  async deleteContent(server: string, target: Proto.EventKey): Promise<void> {
    const body = Proto.DeleteContentRequest.toBinary(
      Proto.DeleteContentRequest.create({ target }),
    );
    await this.client.core.deleteContent(
      server,
      body.buffer as ArrayBuffer,
      this.login,
    );
  }

  /**
   * This actor's current servers, followed by every other server this
   * identity has ever listed in its identity chain.
   */
  identityServerHistory(): string[] {
    const servers = new Set(this.servers);

    let chain: Proto.EventBundle[] = [];
    try {
      chain = this.client.resolveIdentityChain(this.identity);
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
   * Ask every server this identity has ever listed to delete it
   * (`IdentityService.DeleteIdentity`). Never throws for a server; each
   * outcome is returned.
   */
  async deleteRemoteIdentity(): Promise<IdentityDeletionResult[]> {
    const servers = this.identityServerHistory();
    const results = await Promise.allSettled(
      servers.map((server) =>
        this.client.core.deleteIdentity(server, this.login),
      ),
    );

    return results.map((result, i): IdentityDeletionResult => {
      const server = servers[i]!;
      if (result.status === 'fulfilled') return { server, deleted: true };
      console.error(`Identity deletion failed for ${server}:`, result.reason);
      return { server, deleted: false, error: result.reason };
    });
  }

  /**
   * Mark every notification of this identity as read on each of its servers
   * (`NotificationService.AcknowledgeNotifications`), up to the notification
   * `lastSeen` triggered. Per-server failures are logged but do not throw.
   */
  async acknowledgeNotifications(lastSeen: Proto.EventKey): Promise<void> {
    const body = Proto.AcknowledgeNotificationsRequest.toBinary(
      Proto.AcknowledgeNotificationsRequest.create({ lastSeen }),
    );
    const results = await Promise.allSettled(
      this.servers.map((server) =>
        this.client.core.acknowledgeNotifications(
          server,
          body.buffer as ArrayBuffer,
          this.login,
        ),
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
   * Assemble a new event in-memory using the content provided and our local
   * knowledge of this identity's events.
   */
  async buildEvent({
    collection,
    content,
  }: BuildEventArgs): Promise<BuiltEvent> {
    const core = this.client.core;
    const identityKey = this.identity;
    const signer = this.keyPair.publicKey;

    const contentBytes = Proto.Content.toBinary(content);
    const sequence = core.nextSequence(identityKey, collection);

    // identity_sequence must reference an identity event signed by the
    // signing key.
    const identitySequence =
      collection === COLLECTION.IDENTITY
        ? sequence
        : core.getIdentitySequence(
            identityKey,
            Proto.PublicKey.toBinary(signer).buffer as ArrayBuffer,
          );

    if (!identitySequence) {
      throw new Error(
        'Cannot build event: signing key has no identity event for the identity (broken pairing?)',
      );
    }

    const previousSignature = new Uint8Array(
      core.previousSignature(identityKey, collection),
    );
    const previousRoot = new Uint8Array(
      core.previousRoot(identityKey, collection),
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
      contentDigest: this.client.contentManager.buildDigest(contentBytes),
      createdAt: BigInt(Date.now()),
      application: this.client.application,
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
   * Serialize and sign a new event using our key pair.
   */
  async signEvent(event: Proto.Event): Promise<Proto.SignedEvent> {
    const eventBytes = Proto.Event.toBinary(event);
    const keyPair = this.keyPair;

    const signedEventBytes = await this.client.core.signEvent(
      eventBytes.buffer as ArrayBuffer,
      {
        sign: async (bytes: ArrayBuffer): Promise<ArrayBuffer> => {
          const signature = await this.client.crypto.sign(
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
    signedEvent,
    content,
    contentBytes,
  }: CommitEventArgs): Promise<void> {
    // Persist locally
    await this.client.storage.events.create(
      this.identity,
      signedEvent,
      contentBytes,
    );

    // Copy to rs-core
    const bundle: LocalBundle = { signedEvent, contentBytes };
    this.client.copyBundles([bundle]);

    // Notify listeners
    this.client.events.emitContentCreated({ signedEvent, content });
  }

  /**
   * Create a new event as this identity.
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
    // Derive event and serialized content
    const { event, eventKey, contentBytes } = await this.buildEvent({
      collection,
      content,
    });

    // Sign event
    const signedEvent = await this.signEvent(event);

    // Store blobs
    if (blobs) {
      for (const { digest, bytes } of blobs) {
        await this.client.fileStore.put(this.identity, digest, bytes);
      }
    }

    // Persist event and content locally
    // This event can be considered canonical after this succeeds
    await this.commitEvent({
      signedEvent,
      content,
      contentBytes,
    });

    // Expose all relevant objects to caller
    return {
      signedEvent,
      event,
      eventKey,
      signer: this.keyPair.publicKey,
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
    const clockBytes = this.client.core.buildVectorClock(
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
   * Identities this identity blocks, derived from local block events.
   */
  blockedIdentities(): string[] {
    return this.client.core.blockedIdentitiesFor(this.identity);
  }

  /**
   * Set (overwrite) the push subscriptions of `target` on each of the push
   * servers in `servers` listen for notifications for this identity.
   *
   * TODO: move to polycentric client and accept a list of identities to
   * subscribe to.
   */
  async setDevicePushSubscriptions(
    servers: string[],
    target: Proto.PushTarget,
  ): Promise<void> {
    // Assemble and send out each request
    const results = await Promise.allSettled(
      servers.map(async (server) => {
        const jwt = await createServerJwt({
          keyPair: this.keyPair,
          iss: this.identity,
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

        await this.client.core.setDevicePushSubscriptions(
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
        this.client.core.setDevicePushSubscriptions(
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
   * Hash `bytes` and save to the local filestore under this identity.
   * Returns the matching `Blob` proto. Does not upload to servers.
   */
  async commitBlob(bytes: Uint8Array, mimeType: string): Promise<Proto.Blob> {
    const digest: Proto.ContentDigest = {
      type: Proto.ContentDigestType.SHA256,
      value: sha256(bytes),
    };

    await this.client.fileStore.put(this.identity, digest, bytes);

    return Proto.Blob.create({
      digest,
      mimeType,
      size: BigInt(bytes.length),
    });
  }

  /**
   * Pull signed events for this identity from its servers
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
    const identity = this.identity;

    // Only filter by heads when doing a partial pull or `after` was specified.
    let heads: Proto.EventKey[] | undefined = after;

    if (partial && !heads) {
      // Partial pulls will skip events at or before each event stream head.
      // Find each head event and then map it to the filter format.
      heads = await this.client.storage.events.getHeads(identity);
    }

    // Fetch new bundles from server
    const bundles = await this.client.listEvents({
      identity,
      heads,
      queryOpts: { servers: this.servers, authAs: this.login },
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
        await this.saveBundle(bundle);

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
    await this.client.contentManager.pullBlobs(this, blobs);

    if (bundles.length > 0) {
      this.client.events.emitPulled(identity);
    }

    return bundles.length;
  }

  /**
   * Persist each event bundle in order under this identity.
   * Throws on the first malformed bundle or failed write.
   */
  async saveBundles(bundles: Proto.EventBundle[]): Promise<void> {
    for (const bundle of bundles) {
      await this.saveBundle(bundle);
    }
  }

  /**
   * Try persisting this event bundle under this identity.
   * Throws if anything goes wrong.
   */
  async saveBundle(bundle: Proto.EventBundle): Promise<void> {
    const signedEvent = bundle.signedEvent;
    if (!signedEvent) throw new Error('Bundle is missing signedEvent');

    // Validation of the event's signature and content's digest is done in the
    // event store now.
    // TODO: consider moving back to syncing logic?
    const contentBytes = bundle.serializedContent?.contentBytes;
    await this.client.storage.events.persist(
      this.identity,
      signedEvent,
      contentBytes,
    );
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
  ): ((server: string) => Promise<PushResult | undefined>) | null {
    const core = this.client.core;
    const login = this.login;
    switch (strategy) {
      case SyncStrategy.FULL:
      case SyncStrategy.FULL_PUSH:
        return (server) => core.pushLocalEvents(server, login, false);
      case SyncStrategy.PARTIAL:
      case SyncStrategy.PARTIAL_PUSH:
        return (server) => core.pushLocalEvents(server, login, true);
      case SyncStrategy.FULL_PULL:
      case SyncStrategy.PARTIAL_PULL:
        return null;
    }
  }

  /**
   * Sync events for this identity between this client and the remote
   * servers. Throws only if the pull fails. Per-server push outcomes,
   * including events the servers responded with errors/warnings for, are
   * emitted as `pushResults` on the client's `events`.
   * @returns The number of events pulled
   */
  async sync(strategy?: SyncStrategy): Promise<number> {
    const identity = this.identity;

    strategy = strategy ?? SyncStrategy.PARTIAL;

    const pullFn = this.getPullFn(strategy);
    const pushFn = this.getPushFn(strategy);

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

            const blobData = await this.client.fileStore.get(
              identity,
              blob.digest,
            );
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
      this.client.events.emitPushResults(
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
   * Pull this identity's events whenever its heads move, while this is the
   * client's current actor. Returns `unsubscribe`.
   */
  subscribeHeads(): () => void {
    const identity = this.identity;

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
          if (this.client.currentActor !== this) return;
          await this.localHeads()
            .then((heads) => this.pull(true, heads))
            .catch((err) => {
              console.warn('Live sync pull failed:', err);
            });
        } while (again);
      } finally {
        pulling = false;
      }
    };

    const subscription = this.client.core
      .fetchQuery(['heads', identity], new Query.SubscribeHeads({}), {
        servers: this.servers,
        authAs: this.login,
      })
      .subscribe({
        next: (result) => {
          if (!result.data) return;
          const remote = Proto.ListHeadsResponse.fromBinary(
            new Uint8Array(result.data),
          ).heads;
          void this.isBehind(remote)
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
  private async localHeads(): Promise<Proto.EventKey[]> {
    const storedHeads = await this.client.storage.events.getHeads(
      this.identity,
    );

    // Map a stream to a head
    const stored: Map<string, Proto.EventKey> = new Map(
      storedHeads.map((key) => [streamId(key), key]),
    );

    const cachedHeads = Proto.ListHeadsResponse.fromBinary(
      new Uint8Array(this.client.core.localHeads(this.identity)),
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

  /** Whether any of `remote` is ahead of this identity's local heads. */
  private async isBehind(remote: Proto.EventKey[]): Promise<boolean> {
    const localHeads = await this.localHeads();
    const localMap: Map<string, bigint> = new Map(
      localHeads.map((key) => [streamId(key), key.sequence]),
    );

    return remote.some(
      (head) => (localMap.get(streamId(head)) ?? -1n) < head.sequence,
    );
  }
}

/** Create a `Login` object for rs-core. */
export const toFfiLogin = (
  identity: string,
  publicKey: Proto.PublicKey,
): Login => ({
  identity,
  publicKey: {
    keyType: publicKey.keyType,
    key: publicKey.key.slice().buffer as ArrayBuffer,
  },
});

/** The (collection, signer) event stream of `key`. */
const streamId = (key: Proto.EventKey): string =>
  `${key.collection}:${key.signedBy?.keyType}:${bytesToHex(key.signedBy?.key ?? new Uint8Array())}`;
