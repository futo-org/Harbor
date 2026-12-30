import { COLLECTION, KEY_TYPE, SyncStrategy } from '../constants';
import {
  isIdentityUnknownError,
  RemoteIdentityDeletionError,
  ServerAlreadyAddedError,
} from '../errors';
import type * as Proto from '../proto/v2';
import {
  IdentityManager,
  type IdentityState,
  type PublishArgs,
} from './identity-manager';
import type { PolycentricActor } from './polycentric-actor';
import type { PolycentricClient } from './polycentric-client';

/** Information about a published identity event. */
export interface IdentityUpdate {
  identityKey: string;
  signedEvent: Proto.SignedEvent;
}

export interface RemoveServerOptions {
  /** Leave this identity's data on the server being removed. */
  skipRemoteDeletion?: boolean;
}

/**
 * Each IdentityMutator is tied to a specific actor (and therefore identity).
 * The identity mutator is the intended API for adding new events to an
 * identity's identity chain.
 */
export class IdentityMutator {
  private readonly client: PolycentricClient;

  constructor(private readonly actor: PolycentricActor) {
    this.client = actor.client;
  }

  /**
   * Resolves this actor's identity state.
   * Throws if its chain can't be resolved.
   */
  private resolveState(): IdentityState {
    const state = this.client.identityManager.resolveIdentity(
      this.actor.identity,
    );

    if (!state) throw new Error('No identity chain for actor');
    return state;
  }

  /**
   * Publish an update to this actor's identity state.
   */
  async publishUpdate(args: PublishArgs): Promise<IdentityUpdate> {
    const actor = this.actor;

    // Check authorization
    const oldHead = this.resolveState();

    const isAuthorized = oldHead.rotationKeys.some((key) =>
      IdentityManager.keysEqual(key, actor.keyPair.publicKey),
    );

    if (!isAuthorized) {
      throw new Error('This keypair is not authorized for identity rotation');
    }

    // Create event/content
    const { content } = this.client.identityManager.draftIdentityContent(args);

    // Persist locally
    const { signedEvent } = await actor.createEvent({
      collection: COLLECTION.IDENTITY,
      content,
    });

    // Ensure our server list is up to date with the latest identity state
    actor.refreshServers();

    // Push to servers
    await actor.sync(SyncStrategy.PARTIAL_PUSH);

    return { identityKey: actor.identity, signedEvent };
  }

  /**
   * Adds a signing key to this actor's identity and publishes the updated
   * document.
   */
  async addSigningKey(publicKey: Proto.PublicKey): Promise<Proto.SignedEvent> {
    const state = this.resolveState();

    const signingKeys = [...state.signingKeys, publicKey];
    const { signedEvent } = await this.publishUpdate({ ...state, signingKeys });
    return signedEvent;
  }

  /**
   * Removes a signing key from this actor's identity and publishes the
   * updated document.
   */
  async removeSigningKey(
    publicKey: Proto.PublicKey,
  ): Promise<Proto.SignedEvent> {
    const state = this.resolveState();

    const signingKeys = state.signingKeys.filter(
      (k) => !IdentityManager.keysEqual(k, publicKey),
    );

    const { signedEvent } = await this.publishUpdate({ ...state, signingKeys });
    return signedEvent;
  }

  /**
   * Adds a rotation key to this actor's identity and publishes the updated
   * document.
   */
  async addRotationKey(publicKey: Proto.PublicKey): Promise<Proto.SignedEvent> {
    const state = this.resolveState();

    const keyExists = state.rotationKeys.some((k) =>
      IdentityManager.keysEqual(k, publicKey),
    );

    if (keyExists) {
      throw new Error('Rotation key already exists');
    }

    const rotationKeys = [...state.rotationKeys, publicKey];
    const { signedEvent } = await this.publishUpdate({
      ...state,
      rotationKeys,
    });

    return signedEvent;
  }

  /**
   * Removes a rotation key from this actor's identity and publishes the
   * updated document.
   */
  async removeRotationKey(
    publicKey: Proto.PublicKey,
  ): Promise<Proto.SignedEvent> {
    const state = this.resolveState();

    const rotationKeys = state.rotationKeys.filter(
      (k) => !IdentityManager.keysEqual(k, publicKey),
    );

    const { signedEvent } = await this.publishUpdate({
      ...state,
      rotationKeys,
    });

    return signedEvent;
  }

  /**
   * Adds a server to this actor's identity document and publishes the update.
   * Calls the server's `GetInfo` first — an unreachable server is not added.
   */
  async addServer(url: string): Promise<Proto.SignedEvent> {
    const state = this.resolveState();

    // An identity that has never configured its list starts from the
    // client's seed servers.
    const servers = state.servers ?? this.client.seedServers;
    if (servers.includes(url)) {
      throw new ServerAlreadyAddedError();
    }

    await this.client.core.getServerInfo(url);

    const { signedEvent } = await this.publishUpdate({
      ...state,
      servers: [...servers, url],
    });
    return signedEvent;
  }

  /**
   * Asks a server to delete this identity
   * (`IdentityService.DeleteIdentity`), then removes it from this actor's
   * identity document and publishes the update. Throws
   * `RemoteIdentityDeletionError` and leaves the document unchanged when the
   * deletion fails; `skipRemoteDeletion` removes the server without it.
   */
  async removeServer(
    url: string,
    options?: RemoveServerOptions,
  ): Promise<Proto.SignedEvent> {
    const state = this.resolveState();

    const current = state.servers ?? this.client.seedServers;
    const servers = current.filter((s) => s !== url);
    if (servers.length === current.length) {
      throw new Error('Server not found');
    }

    if (!options?.skipRemoteDeletion) {
      try {
        await this.client.core.deleteIdentity(url, this.actor.login);
      } catch (e) {
        throw new RemoteIdentityDeletionError(
          url,
          isIdentityUnknownError(e),
          e,
        );
      }
    }

    const { signedEvent } = await this.publishUpdate({ ...state, servers });
    return signedEvent;
  }

  /**
   * Generate a new recovery keypair for this actor's identity and publish
   * a new identity event with it.
   * Returns the private key so it can be saved.
   */
  async rotateRecoveryKey(): Promise<Proto.PrivateKey> {
    const state = this.resolveState();

    const keyType = KEY_TYPE.ED25519;

    // Generate new key pair for recovery
    const { privateKey, publicKey } =
      await this.client.crypto.generateKeyPair(keyType);

    // Try persisting a new identity event locally and publishing it to servers
    await this.publishUpdate({
      ...state,
      recoveryKey: { keyType, key: publicKey },
    });

    return { keyType, key: privateKey };
  }
}
