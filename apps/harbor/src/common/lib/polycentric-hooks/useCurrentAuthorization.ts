import { usePolycentricSnapshot } from '@/src/common/lib/polycentric-hooks';
import {
  IdentityManager,
  type PolycentricActor,
} from '@polycentric/react-native-sdk';
import { useMemo, useState } from 'react';

export interface CurrentAuthorization {
  /** Whether the current session is authorized to rotate in the identity chain. */
  canRotate: boolean;

  /** Whether the current session is authorized to sign new events. */
  canSign: boolean;
}

export interface CurrentAuthorizationHookResult extends CurrentAuthorization {
  /** Refresh from the current local state */
  refresh: () => void;
}

function findAuthorization(
  actor: PolycentricActor | null,
): CurrentAuthorization {
  if (!actor) return { canRotate: false, canSign: false };
  const myKey = actor.keyPair.publicKey;

  const identityState = actor.client.identityManager.resolveIdentity(
    actor.identity,
  );

  if (!identityState) return { canRotate: false, canSign: false };

  const canRotate = identityState.rotationKeys.some((k) =>
    IdentityManager.keysEqual(k, myKey),
  );

  const canSign =
    canRotate ||
    identityState.signingKeys.some((k) => IdentityManager.keysEqual(k, myKey));

  return { canRotate, canSign };
}

export function useCurrentAuthorization(): CurrentAuthorizationHookResult {
  const { actor } = usePolycentricSnapshot();

  // TODO: this should be reactive instead of having a `refresh()` function.
  // However, `resolveIdentity()` goes through rs-core to get the
  // latest identity state.
  // It's not clear what the dependency list should be for it to refresh properly.
  const [authorization, setAuthorization] = useState(() =>
    findAuthorization(actor),
  );

  return useMemo(() => {
    return {
      ...authorization,
      refresh: () => {
        setAuthorization(findAuthorization(actor));
      },
    };
  }, [actor, authorization]);
}
