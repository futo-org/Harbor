import {
  bytesToHex,
  createServerJwt,
  IdentityManager,
  type KeyAuthorization,
} from '@polycentric/react-native-sdk';
import { useEffect } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import {
  setTelemetryAuthTokenProvider,
  setTelemetryIdentity,
} from './lib/identity';

/** Mirrors the active identity into the telemetry layer, which runs outside React. */
export function TelemetryIdentitySync() {
  const { client } = usePolycentric();
  const { identityKey } = useCurrentIdentity();

  useEffect(() => {
    setTelemetryAuthTokenProvider(async (audience) => {
      const actor = client.currentActor;
      if (!actor) return null;

      return createServerJwt({
        keyPair: actor.keyPair,
        iss: actor.identity,
        aud: audience,
      });
    });
    return () => setTelemetryAuthTokenProvider(null);
  }, [client]);

  useEffect(() => {
    const actor = client.currentActor;
    if (!actor) {
      setTelemetryIdentity({
        identityKey: null,
        signingKey: null,
        canRotate: false,
        canSign: false,
      });

      return;
    }

    const publicKey = actor.keyPair.publicKey;
    const state = client.identityManager.resolveIdentity(actor.identity);

    let auth: KeyAuthorization | null = null;
    if (state) {
      auth = IdentityManager.checkAuthorization(state, publicKey);
    }

    setTelemetryIdentity({
      identityKey,
      signingKey: bytesToHex(publicKey.key),
      canSign: auth === 'rotation' || auth === 'signing',
      canRotate: auth === 'rotation',
    });
  }, [client, identityKey]);

  return null;
}
