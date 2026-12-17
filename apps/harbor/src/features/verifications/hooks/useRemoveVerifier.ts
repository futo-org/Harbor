import {
  COLLECTION,
  type PolycentricActor,
  SyncStrategy,
  v2,
} from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import {
  type DecodedBundle,
  decodeBundle,
  eventKeyId,
} from '@/src/common/lib/polycentric-hooks/helpers';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import type { DecodedClaim } from './useClaimById';

// Remove a requested verifier from the current identity's own claim.
export default function useRemoveVerifier(claim: DecodedClaim) {
  const { client, requireActor } = usePolycentric();
  const [isPending, setPending] = useState(false);

  return {
    isPending,
    submit: async (verifier: string): Promise<void> => {
      if (isPending) {
        throw 'Already pending';
      }
      const actor = requireActor();
      setPending(true);
      try {
        await removeVerifier(actor, claim.id, verifier);

        // Refresh the claim's requested verifiers and the claim list
        // concurrently with the sync since the removal is already available
        // locally in rs-core.
        invalidateQuery(client, ['verification-targets', claim.id]);
        invalidateQuery(client, ['claims-list', claim.identity]);

        try {
          await actor.sync(SyncStrategy.PARTIAL_PUSH);
        } catch (e) {
          console.warn('Failed to push verifier removal to servers:', e);
        }

        // Refresh the verifier's inbox from servers.
        invalidateQuery(client, ['targeted-verification-claims', verifier]);
      } finally {
        setPending(false);
      }
    },
  };
}

/**
 * Tombstone every VerificationTarget the active identity wrote for `claimId`
 * that names `verifier`.
 * The caller must push to servers for the removal to be shared with others.
 */
export async function removeVerifier(
  actor: PolycentricActor,
  claimId: string,
  verifier: string,
): Promise<void> {
  const self = actor.identity;

  const targets = actor.client
    .listValidEvents(self, COLLECTION.VERIFICATIONS)
    .map((bundle) => decodeBundle(bundle, 'verificationTarget'))
    .filter(
      (entry): entry is DecodedBundle<'verificationTarget'> =>
        entry !== null &&
        entry.event.key !== undefined &&
        entry.content.claimEventKey !== undefined &&
        eventKeyId(entry.content.claimEventKey) === claimId &&
        entry.content.targetIdentities.includes(verifier),
    );
  if (targets.length === 0) return;

  // Delete tombstones the whole target event. Harbor writes one identity per
  // target for non-platform claims, so this removes exactly one verifier
  for (const { event } of targets) {
    const deleteContent = v2.Content.create({
      contentBody: { oneofKind: 'delete', delete: { eventKey: event.key } },
    });
    await actor.createEvent({
      collection: COLLECTION.VERIFICATIONS,
      content: deleteContent,
    });
  }
}
