import { SyncStrategy } from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import type { Platform } from '../utils/platforms';
import { verifierApi } from '../utils/verifier-api';
import { oauthSignIn } from './useOAuthVerifyPlatformClaim';
import { addVerifierBotTargets } from './useRequestVerification';

/**
 * (Re-)verify an existing platform claim. Text platforms re-check the
 * profile; OAuth platforms run the sign-in again.
 */
export default function useRequestPlatformVerification() {
  const { client, requireActor } = usePolycentric();
  const [isPending, setPending] = useState(false);

  return {
    isPending,
    submit: async ({
      platform,
      claimId,
    }: {
      platform: Platform;
      claimId: string;
    }): Promise<void> => {
      if (isPending) {
        throw 'Already pending';
      }
      const actor = requireActor();
      setPending(true);
      try {
        const types = (await verifierApi.platformVerifiers()).get(
          platform.slug,
        );
        await addVerifierBotTargets(actor, claimId);

        // Let's push the verification request event before requesting the
        // verification from the bot.
        try {
          await actor.sync(SyncStrategy.PARTIAL_PUSH);
        } catch (e) {
          console.warn('Failed to push verification targets to servers:', e);
        }

        invalidateQuery(client, ['verification-targets', claimId]);

        if (types?.has('text')) {
          await verifierApi.requestTextVerify(platform.slug, claimId);
        } else if (types?.has('oauth')) {
          const { server, token } = await oauthSignIn(platform);
          await verifierApi.requestOAuthVerify(
            server,
            platform.slug,
            claimId,
            token,
          );
        } else {
          throw new Error(`No verifier available for ${platform.name}`);
        }

        // Ensure the new verification is shown.
        invalidateQuery(client, ['claims-list', actor.identity]);
        invalidateQuery(client, ['verification-verifies', claimId]);
      } finally {
        setPending(false);
      }
    },
  };
}
