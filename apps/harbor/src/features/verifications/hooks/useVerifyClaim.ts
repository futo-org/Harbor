import { COLLECTION, SyncStrategy, v2 } from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { useToast } from '@/src/common/components/toast/useToast';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { hexToBytes } from '@/src/common/lib/polycentric-hooks/helpers';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';

// Verify a claim as the current identity by publishing a VerificationVerify
// event referencing the claim.
export default function useVerifyClaim() {
  const { client, requireActor } = usePolycentric();
  const [isPending, setPending] = useState(false);
  const toast = useToast();

  return {
    isPending,
    verify: async ({
      claimId,
    }: {
      // Hex-encoded claim event key (`DecodedClaim.id`).
      claimId: string;
    }): Promise<void> => {
      if (isPending) {
        throw 'Already pending';
      }
      const actor = requireActor();
      setPending(true);
      try {
        const claimEventKey = v2.EventKey.fromBinary(hexToBytes(claimId));
        const content = v2.Content.create({
          contentBody: {
            oneofKind: 'verificationVerify',
            verificationVerify: { claimEventKey },
          },
        });
        await actor.createEvent({
          collection: COLLECTION.VERIFICATIONS,
          content,
        });

        // Refresh the claim's verifier list concurrently with the sync since
        // the new verify is already available locally in rs-core.
        invalidateQuery(client, ['verification-verifies', claimId]);

        toast.success('Verified!');

        // Delivery to servers is best-effort — the verify is already saved
        // locally and will be pushed on the next sync if this fails.
        try {
          await actor.sync(SyncStrategy.PARTIAL_PUSH);
        } catch (e) {
          console.warn('Failed to push verification to servers:', e);
        }

        // Refresh our verification inbox from servers.
        invalidateQuery(client, [
          'targeted-verification-claims',
          actor.identity,
        ]);
      } finally {
        setPending(false);
      }
    },
  };
}
