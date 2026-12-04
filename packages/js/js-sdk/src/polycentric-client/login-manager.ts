import { sha256 } from '@noble/hashes/sha2.js';
import { COLLECTION, SyncStrategy } from '../constants';
import type {
  LoginDetails,
  LoginId,
  LoginOverview,
  LoginStatus,
} from '../platform-interfaces/login-repository';
import * as Proto from '../proto/v2';
import { KeyType, PrivateKey, PublicKey } from '../proto/v2';
import { bytesToHex } from '../utils/hex';
import {
  IdentityManager,
  type IdentityState,
  type KeyAuthorization,
  type PublishArgs,
} from './identity-manager';
import type { IdentityUpdate } from './identity-mutator';
import type { PolycentricActor } from './polycentric-actor';
import type { PolycentricClient } from './polycentric-client';
import type { KeyPair, LocalBundle } from './types';

export type SignupOpts = {
  /** When specified, use these servers instead of the client's seed servers. */
  servers?: string[];
};

/** Genesis info for a new identity still being created. */
export type SignupInfo = {
  actor: PolycentricActor;
  login: LoginId;
  keyPair: KeyPair;
  genesisEvent: Proto.SignedEvent;
  identityContent: Proto.Content;
  serializedContent: Proto.SerializedContent;
};

/** Info for an ongoing login session. */
export type PendingLogin = LoginDetails & {
  keyPair: KeyPair;
  actor: PolycentricActor;
};

/**
 * Derive the new status that a login should have based on its existing status
 * and the power derived from resolving the latest identity state.
 * Returns `null` when no status update should be made.
 */
export function deriveKeyStatus(
  status: LoginStatus,
  power: KeyAuthorization | null,
): LoginStatus | null {
  if (status === 'pendingDeletion') return null;

  let target: LoginStatus;
  if (power === 'rotation') {
    target = 'liveRotationKey';
  } else if (power === 'signing') {
    target = 'liveSigningKey';
  } else if (status === 'liveRotationKey' || status === 'liveSigningKey') {
    target = 'revoked';
  } else {
    return null;
  }

  return target === status ? null : target;
}

export class LoginManager {
  constructor(private readonly client: PolycentricClient) {}

  async generateKeyPair(keyType?: KeyType): Promise<KeyPair> {
    if (!keyType) {
      keyType = KeyType.ED25519;
    }

    const { privateKey: privateKeyRaw, publicKey: publicKeyRaw } =
      await this.client.crypto.generateKeyPair(keyType);

    const privateKey = PrivateKey.create({
      keyType,
      key: privateKeyRaw,
    });
    const publicKey = PublicKey.create({
      keyType,
      key: publicKeyRaw,
    });

    return { privateKey, publicKey, keyType };
  }

  /**
   * Try restoring the active login from storage.
   * Returns whether a login was successfully restored.
   */
  async restore(): Promise<boolean> {
    const login = await this.client.storageDriver.getActiveLogin();
    if (!login) return false;

    await this.client.loginAs(login, false);
    return true;
  }

  /**
   * Publish a new login event and mark the login as live.
   * This method does not check that we are properly authorized to log in as
   * this identity.
   */
  async publishLogin(
    actor: PolycentricActor,
    args: PublishArgs,
  ): Promise<IdentityUpdate> {
    // Create event/content
    const { identity, content } =
      this.client.identityManager.draftIdentityContent(args);

    const publicKey = actor.keyPair.publicKey;

    const power = IdentityManager.checkAuthorization(identity, publicKey);
    if (!power) throw new Error('Key is not authorized by the identity');

    const { event, contentBytes } = await actor.buildEvent({
      collection: COLLECTION.IDENTITY,
      content,
    });

    // Persist locally
    const signedEvent = await actor.signEvent(event);
    await actor.commitEvent({ signedEvent, content, contentBytes });

    // At this point, we have saved the identity event authorizing us locally
    // and are fully committed to the switch.
    await this.finishLogin({ identity: actor.identity, publicKey }, power);
    await this.client.loginAs(actor);

    // Push to servers
    // Push errors are currently swallowed
    await actor.sync(SyncStrategy.PARTIAL_PUSH);

    return { identityKey: actor.identity, signedEvent };
  }

  /**
   * Attempt to claim an identity:
   * - Fetch the identity's chain
   * - Check that we are authorized
   * - Adopt the identity and pull its events
   * - Re-publish the identity event under our signing key
   *
   * Returns the adopted identity state. Throws on any failure.
   */
  async claim(
    pendingLogin: PendingLogin,
    servers?: string[],
  ): Promise<IdentityState> {
    const { actor, identity, publicKey } = pendingLogin;

    // Hydrate all known identity events for `identity` to rs-core
    await this.client.listEvents({
      identity,
      collection: COLLECTION.IDENTITY,
      queryOpts: {
        servers: servers?.length ? servers : actor.servers,
      },
    });

    // Check that we are authorized
    const state = this.client.identityManager.resolveIdentity(identity);
    if (!state || !IdentityManager.checkAuthorization(state, publicKey)) {
      throw new Error('Unable to verify authorization');
    }

    // Persist all of the identity events needed to authorize us.
    const chain = this.client.resolveIdentityChain(identity);
    await actor.saveBundles(chain);

    // Re-publish the same identity document signed by our own key,
    // proving this key acknowledged its membership.
    // This call will commit another identity event and switch our active
    // identity to `identity`.
    await this.publishLogin(actor, { ...state });

    // Sync in this identity's other events in the background.
    actor
      .sync(SyncStrategy.PARTIAL_PULL)
      .catch((e) => console.error(`Pull error after claim: ${e}`));

    return state;
  }

  /**
   * Copy a backup's identity chain into rs-core, so that resolving the identity
   * accounts for what the backup knows.
   * The identity chain is not persisted to local storage but will remain cached
   * by rs-core.
   */
  copyBackupEvents(backup: Proto.IdentityBackup): void {
    const bundles: LocalBundle[] = [];

    for (const { signedEvent, serializedContent } of backup.identityChain) {
      if (!signedEvent) continue;

      bundles.push({
        signedEvent,
        contentBytes: serializedContent?.contentBytes,
      });
    }

    try {
      this.client.copyBundles(bundles);
    } catch (e) {
      console.warn(`Backup data failed to copy: ${e}`);
    }
  }

  /**
   * Query all relevant servers for identity events and copy them to rs-core.
   */
  private async discoverRemoteIdentityEvents(
    identityKey: string,
  ): Promise<void> {
    const queriedServers = new Set<string>();

    // TODO: online-only fetch mode so that we can skip the local cache here.

    // Each round, query any servers that we have discovered from this identity
    // but haven't queried yet.
    // Stop when we have queried all servers.
    // We expect to have only one round in most cases.
    while (true) {
      const identityState =
        this.client.identityManager.resolveIdentity(identityKey);
      const latestServers = identityState?.servers?.length
        ? identityState.servers
        : this.client.seedServers;

      const serversToQuery = latestServers.filter(
        (s) => !queriedServers.has(s),
      );
      if (serversToQuery.length === 0) break;

      try {
        // The events discovered by this query will be stored in rs-core
        await this.client.listEvents({
          identity: identityKey,
          collection: COLLECTION.IDENTITY,
          queryOpts: {
            servers: [...new Set(serversToQuery)],
          },
        });
      } catch (e) {
        console.error(`Listing identity events failed: ${e}`);
      }

      for (const queried of serversToQuery) {
        queriedServers.add(queried);
      }
    }
  }

  /**
   * Use the backup to authorize `actor`'s key pair and log in.
   */
  async recoverIdentity(
    actor: PolycentricActor,
    backup: Proto.IdentityBackup,
  ): Promise<void> {
    const publicKey = actor.keyPair.publicKey;
    const identityKey = backup.identityKey;
    if (actor.identity !== identityKey) {
      throw new Error('Actor does not match backup identity');
    }
    const recoveryKey = backup.recoveryKey;
    if (!recoveryKey) throw new Error('Backup has no recovery key');

    // Copy backup events to rs-core so we can easily read off the identity head
    this.copyBackupEvents(backup);

    const backupState =
      this.client.identityManager.resolveIdentity(identityKey);
    if (!backupState) throw new Error('Backup has no valid identity chain');

    // Include remote knowledge of the identity chain
    await this.discoverRemoteIdentityEvents(identityKey);

    // This is the identity head that we will work from
    const state = this.client.identityManager.resolveIdentity(identityKey);
    if (!state) throw new Error('No valid identity chain to recover');

    // Confirm that our recovery will be accepted
    if (
      !this.client.identityManager.checkRecoveryKey(recoveryKey, identityKey)
    ) {
      throw new Error('Unable to recover this identity with this backup');
    }

    const payload = new Uint8Array(
      this.client.core.assembleRecoveryPayload(
        identityKey,
        Proto.PublicKey.toBinary(publicKey).buffer as ArrayBuffer,
      ),
    );

    const recoverySignature = await this.client.crypto.sign(
      recoveryKey.key,
      payload,
      recoveryKey.keyType,
    );

    // Only add our key if it's not there already
    const alreadyListed = state.rotationKeys.some((key) =>
      IdentityManager.keysEqual(key, publicKey),
    );

    const rotationKeys = alreadyListed
      ? state.rotationKeys
      : [...state.rotationKeys, publicKey];

    const publishArgs: PublishArgs = {
      ...state,
      rotationKeys,
      recoverySignature,
    };

    // Ensure we have the required identity events to authorize ourself
    // persisted.
    // We persist the existing chain now, and then `publish()` tries to add
    // the final event that we need.
    const identityChain = this.client.resolveIdentityChain(identityKey);
    await actor.saveBundles(identityChain);

    // This call will attempt the identity switch and bail if it fails.
    await this.publishLogin(actor, publishArgs);

    // Best effort sync.
    // We have already published the new identity event, so we won't bail out
    // on failure.
    try {
      await actor.sync(SyncStrategy.PARTIAL_PULL);
    } catch (err: unknown) {
      console.warn('Pull failed after identity recovery:', err);
    }
  }

  /**
   * Generate a key pair and persist it as a pending signup.
   */
  async beginSignup(opts?: SignupOpts): Promise<SignupInfo> {
    const keyPair = await this.generateKeyPair();
    const info = await this.draftSignup(keyPair, opts);

    await this.client.storage.logins.putLogin(
      info.login.identity,
      keyPair,
      'pendingSignup',
    );

    return info;
  }

  /**
   * Update the login's status to be an active rotation key.
   */
  async finishSignup(loginId: LoginId): Promise<void> {
    await this.client.storage.logins.changeLoginStatus(
      loginId.identity,
      loginId.publicKey,
      'liveRotationKey',
    );
  }

  /**
   * Derive the identity key, genesis identity event, etc. from a key pair.
   * Nothing is persisted or published.
   * `beginSignup()` should be preferred where possible.
   */
  async draftSignup(keyPair: KeyPair, opts?: SignupOpts): Promise<SignupInfo> {
    const servers = opts?.servers ? opts.servers : this.client.seedServers;

    const identity = Proto.Identity.create({
      rotationKeys: [keyPair.publicKey],
      signingKeys: [],
      revocationBounds: [],
      servers: { urls: [...servers] },
    });

    const content = Proto.Content.create({
      contentBody: { oneofKind: 'identity', identity },
    });

    const contentBytes = Proto.Content.toBinary(content);

    // TODO: standardize this with an rs-common API
    const identityKey = bytesToHex(
      sha256(Proto.Identity.toBinary(identity)),
      32,
    );

    // The bootstrap identity event
    // sequence = 1, identitySequence = 1, vectorClock = [1] for the sole signer.
    const event = Proto.Event.create({
      key: Proto.EventKey.create({
        collection: COLLECTION.IDENTITY,
        identity: identityKey,
        signedBy: keyPair.publicKey,
        sequence: 1n,
      }),
      identitySequence: 1n,
      vectorClock: Proto.VectorClock.create({ sequence: [1n] }),
      previousSignature: new Uint8Array(0),
      contentDigest: this.client.contentManager.buildDigest(contentBytes),
      createdAt: BigInt(Date.now()),
      application: this.client.application,
    });

    const actor = this.client.createActor(identityKey, keyPair);
    const genesisEvent = await actor.signEvent(event);

    return {
      actor,
      login: { identity: identityKey, publicKey: keyPair.publicKey },
      keyPair,
      genesisEvent,
      identityContent: content,
      serializedContent: Proto.SerializedContent.create({ contentBytes }),
    };
  }

  /**
   * Generate a new key pair and register it as a pending login.
   */
  async beginLogin(
    identityKey: string,
    kind: 'pair' | 'recovery',
  ): Promise<PendingLogin> {
    const keyPair = await this.generateKeyPair();
    const status: LoginStatus =
      kind === 'pair' ? 'pendingPair' : 'pendingRecovery';

    await this.client.storage.logins.putLogin(identityKey, keyPair, status);

    return {
      identity: identityKey,
      publicKey: keyPair.publicKey,
      privateKey: keyPair.privateKey,
      status,
      keyPair,
      actor: this.client.createActor(identityKey, keyPair),
    };
  }

  /**
   * Mark the login's key pair as live (authorized).
   */
  async finishLogin(loginId: LoginId, power: KeyAuthorization): Promise<void> {
    const status = power === 'signing' ? 'liveSigningKey' : 'liveRotationKey';

    await this.client.storage.logins.changeLoginStatus(
      loginId.identity,
      loginId.publicKey,
      status,
    );
  }

  /**
   * Update the status of every local login from the latest identity state
   * known to rs-core.
   * Errors from resolving an identity or updating a login status are logged.
   */
  async refreshLoginStatuses(): Promise<void> {
    // Group logins by identity
    const logins = await this.client.storage.logins.listLogins();

    const loginsForIdentity: Map<string, LoginOverview[]> = new Map();
    for (const login of logins) {
      const group = loginsForIdentity.get(login.identity);

      if (group) {
        group.push(login);
      } else {
        loginsForIdentity.set(login.identity, [login]);
      }
    }

    // Update login statuses from the latest identity state
    for (const [identity, group] of loginsForIdentity) {
      try {
        const state = this.client.identityManager.resolveIdentity(identity);
        if (!state) continue;

        for (const login of group) {
          try {
            const power = IdentityManager.checkAuthorization(
              state,
              login.publicKey,
            );

            const next = deriveKeyStatus(login.status, power);
            if (!next) continue;

            await this.client.storage.logins.changeLoginStatus(
              identity,
              login.publicKey,
              next,
            );
          } catch (e) {
            console.warn('refreshLoginStatuses: updating login failed:', e);
          }
        }
      } catch (e) {
        console.warn('refreshLoginStatuses: resolving identity failed:', e);
      }
    }
  }
}
