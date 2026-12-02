import { ed25519 } from '@noble/curves/ed25519.js';
import { KEY_TYPE } from '../constants';
import type { PolycentricClient } from './polycentric-client';
import * as Proto from '../proto/v2';
import { bytesEqual } from '../utils/bytes';

/**
 * Resolved identity state from the latest Identity document.
 */
export interface IdentityState {
  /** The identity key (hex-encoded sha256 of the initial Identity content) */
  identityKey: string;
  /** Rotation keys that control the identity */
  rotationKeys: Proto.PublicKey[];
  /** Signing keys authorized to sign events */
  signingKeys: Proto.PublicKey[];
  /** Bounds keeping pre-revocation events from revoked signers valid. */
  revocationBounds: Proto.RevocationBound[];
  /**
   * Servers this identity pushes to and pulls from. `null` when the
   * identity has never configured its list (clients fall back to their
   * defaults); an empty array is an intentionally empty list.
   */
  servers: string[] | null;
  /**
   * Optional recovery key for recovering access when there are no active
   * sessions. Its only use is for producing recovery signatures.
   */
  recoveryKey: Proto.PublicKey | null;
}

/**
 * Arguments for publishing an update to an existing identity.
 */
export interface PublishArgs {
  rotationKeys: Proto.PublicKey[];
  signingKeys: Proto.PublicKey[];
  servers?: string[] | null;
  revocationBounds?: Proto.RevocationBound[];
  recoveryKey?: Proto.PublicKey | null;
  recoverySignature?: Uint8Array | null;
}

/** New, unpublished identity content. */
export interface IdentityDraft {
  identity: Proto.Identity;
  content: Proto.Content;
}

/** The authority a key holds over an identity. */
export type KeyAuthorization = 'rotation' | 'signing';

/**
 * IdentityManager contains general identity helpers for the client.
 */
export class IdentityManager {
  static keysEqual(a: Proto.PublicKey, b: Proto.PublicKey): boolean {
    return a.keyType === b.keyType && bytesEqual(a.key, b.key);
  }

  /**
   * Returns whether `key` is authorized for rotation, signing, or nothing
   * in the given identity state.
   */
  static checkAuthorization(
    identity: {
      rotationKeys: Proto.PublicKey[];
      signingKeys: Proto.PublicKey[];
    },
    key: Proto.PublicKey,
  ): KeyAuthorization | null {
    if (identity.rotationKeys.some((k) => IdentityManager.keysEqual(k, key))) {
      return 'rotation';
    }

    if (identity.signingKeys.some((k) => IdentityManager.keysEqual(k, key))) {
      return 'signing';
    }

    return null;
  }

  constructor(private readonly client: PolycentricClient) {}

  /**
   * Resolves an identity's latest known valid state from rs-core's store.
   * Returns `null` if no valid chain can be found locally for the given
   * identity.
   */
  resolveIdentity(identityKey: string): IdentityState | null {
    const identityBytes = this.client.core.resolveIdentity(identityKey);
    if (!identityBytes) return null;

    const identity = Proto.Identity.fromBinary(new Uint8Array(identityBytes));

    return {
      identityKey,
      rotationKeys: identity.rotationKeys,
      signingKeys: identity.signingKeys,
      revocationBounds: identity.revocationBounds,
      servers: identity.servers ? identity.servers.urls : null,
      recoveryKey: identity.recoveryKey ?? null,
    };
  }

  /**
   * Derive an identity document content from the provided args.
   * Does not do any validation or authorization checks.
   */
  draftIdentityContent(args: PublishArgs): IdentityDraft {
    const {
      rotationKeys,
      signingKeys,
      servers = null,
      revocationBounds = [],
      recoveryKey = null,
      recoverySignature = null,
    } = args;

    const identity = Proto.Identity.create({
      rotationKeys,
      signingKeys,
      revocationBounds,
      servers: servers ? { urls: servers } : undefined,
      recoveryKey: recoveryKey ?? undefined,
      recoverySignature: recoverySignature ?? undefined,
    });

    const content = Proto.Content.create({
      contentBody: { oneofKind: 'identity', identity },
    });

    return { identity, content };
  }

  isRotationKeyForIdentity(
    identityKey: string,
    publicKey: Proto.PublicKey,
  ): boolean {
    const state = this.resolveIdentity(identityKey);
    if (!state) return false;
    return state.rotationKeys.some((k) =>
      IdentityManager.keysEqual(k, publicKey),
    );
  }

  /**
   * Returns whether `privateKey` is the corresponding private key to the
   * recovery public key stored for `identityKey`.
   */
  checkRecoveryKey(privateKey: Proto.PrivateKey, identityKey: string): boolean {
    if (privateKey.keyType !== KEY_TYPE.ED25519) return false;

    const recoveryKey = this.resolveIdentity(identityKey)?.recoveryKey;
    if (!recoveryKey || recoveryKey.keyType !== KEY_TYPE.ED25519) return false;

    let derived: Uint8Array;
    try {
      derived = ed25519.getPublicKey(privateKey.key);
    } catch {
      return false;
    }

    return bytesEqual(derived, recoveryKey.key);
  }
}
