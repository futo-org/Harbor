import {
  COLLECTION,
  type PolycentricActor,
  SyncStrategy,
  v2,
} from '@polycentric/react-native-sdk';
import { router } from 'expo-router';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { hexToBytes } from '@/src/common/lib/polycentric-hooks/helpers';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import type { DecodedClaim } from './useClaimById';

/** Tombstone a claim with a Delete event. Pushed to servers best-effort. */
export async function deleteClaim(
  actor: PolycentricActor,
  claimId: string,
): Promise<void> {
  const eventKey = v2.EventKey.fromBinary(hexToBytes(claimId));
  const deleteContent = v2.Content.create({
    contentBody: { oneofKind: 'delete', delete: { eventKey } },
  });
  await actor.createEvent({
    collection: COLLECTION.VERIFICATIONS,
    content: deleteContent,
  });

  try {
    await actor.sync(SyncStrategy.PARTIAL_PUSH);
  } catch (e) {
    console.warn('Failed to push claim deletion to servers:', e);
  }
}

// Actions for a verification claim (currently just delete).
export default function useClaimActions(claim: DecodedClaim) {
  const { client, requireActor } = usePolycentric();

  // Tombstone the claim, refresh the creator's list, and leave the
  // now-deleted claim's screen.
  const deleteAsync = async () => {
    const actor = requireActor();
    await deleteClaim(actor, claim.id);

    invalidateQuery(client, ['claims-list', claim.identity]);

    if (router.canGoBack()) router.back();
  };

  return { deleteAsync };
}
