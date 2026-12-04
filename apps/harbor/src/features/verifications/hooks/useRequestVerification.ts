import {
  COLLECTION,
  type PolycentricActor,
  SyncStrategy,
  v2,
} from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { hexToBytes } from '@/src/common/lib/polycentric-hooks/helpers';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import { verifierApi } from '../utils/verifier-api';

/**
 * Publish a VerificationTarget aiming a claim at identities. Committed
 * locally — the caller owns syncing.
 */
export async function publishVerificationTarget(
  actor: PolycentricActor,
  claimEventKey: v2.EventKey,
  targetIdentities: string[],
): Promise<void> {
  const content = v2.Content.create({
    contentBody: {
      oneofKind: 'verificationTarget',
      verificationTarget: {
        claimEventKey,
        targetIdentities,
      },
    },
  });
  await actor.createEvent({ collection: COLLECTION.VERIFICATIONS, content });
  try {
    await actor.sync(SyncStrategy.PARTIAL_PUSH);
  } catch (err) {
    console.error(err);
  }
}

/**
 * Publish a VerificationTarget aiming a claim at the configured verifier
 * bots, so a bot verify is preceded by a request like any other
 * verification. `claimId` is the hex event key (`DecodedClaim.id`).
 */
export async function publishVerifierBotTargets(
  actor: PolycentricActor,
  claimId: string,
): Promise<void> {
  const bots = await verifierApi.verifierIdentities();
  if (bots.size === 0) return;
  const claimEventKey = v2.EventKey.fromBinary(hexToBytes(claimId));
  await publishVerificationTarget(actor, claimEventKey, [...bots]);
  invalidateQuery(actor.client, ['verification-targets', claimId]);
}

// Request verification of an existing claim from a specific identity.
export default function useRequestVerification() {
  const { client, requireActor } = usePolycentric();
  const [isPending, setPending] = useState(false);

  return {
    isPending,
    submit: async ({
      claimId,
      identity,
    }: {
      // Hex-encoded claim event key (`DecodedClaim.id`).
      claimId: string;
      // Identity to request the verification from.
      identity: string;
    }): Promise<void> => {
      if (isPending) {
        throw 'Already pending';
      }
      const actor = requireActor();
      setPending(true);
      try {
        const claimEventKey = v2.EventKey.fromBinary(hexToBytes(claimId));
        await publishVerificationTarget(actor, claimEventKey, [identity]);

        // Delivery to servers is best-effort — the target is already saved
        // locally and will be pushed on the next sync if this fails.
        try {
          await actor.sync(SyncStrategy.PARTIAL_PUSH);
        } catch (e) {
          console.warn('Failed to push verification target to servers:', e);
        }

        // Refresh the claim's requested-verifiers list.
        invalidateQuery(client, ['verification-targets', claimId]);
      } finally {
        setPending(false);
      }
    },
  };
}
