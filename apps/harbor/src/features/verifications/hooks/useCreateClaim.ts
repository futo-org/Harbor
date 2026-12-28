import { COLLECTION, SyncStrategy, v2 } from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import {
  eventKeyId,
  getKeyFingerprint,
} from '@/src/common/lib/polycentric-hooks/helpers';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import { useClaimCreateOptions } from '../claims/create/ClaimCreateContext';
import { encodeFieldValue, serializeSchema } from '../utils/schemas';
import { addVerificationTargets } from './useRequestVerification';

// Identifies a created claim event for routing to its view.
export interface ClaimRef {
  // Hex-encoded event key (`DecodedClaim.id`).
  id: string;
  identity: string;
  keyFingerprint: string;
  sequence: string;
}

export default function useCreateClaim() {
  const { client, requireActor } = usePolycentric();
  // When set, the fresh claim is targeted at this identity for verification.
  const { requestFrom } = useClaimCreateOptions();

  const [isPending, setPending] = useState<boolean>(false);

  return {
    isPending,
    submit: async ({
      schema,
      values,
      images = [],
      alsoRequestFrom = [],
      syncAfter = true,
    }: {
      schema: v2.VerificationSchema;
      values: Record<string, string>;
      images?: v2.ImageSet[];
      // More identities to request verification from, e.g. an event's hosts.
      alsoRequestFrom?: string[];
      // Push the new events to servers and refresh the creator's claim list.
      // Callers should sync and invalidate queries manually when set to false.
      syncAfter?: boolean;
    }): Promise<ClaimRef> => {
      if (isPending) {
        throw 'Already pending';
      }
      const actor = requireActor();
      setPending(true);

      try {
        const fields: { [key: string]: Uint8Array } = {};
        for (const field of schema.fields) {
          const raw = values[field.key]?.trim() ?? '';
          // Omit empty fields; required ones are validated by the caller.
          if (raw.length === 0) continue;
          fields[field.key] = encodeFieldValue(field.kind, raw);
        }

        const content = v2.Content.create({
          contentBody: {
            oneofKind: 'verificationClaim',
            verificationClaim: {
              schema: serializeSchema(schema),
              fields,
              // TODO: switch to `media` once media display is implemented
              images,
              media: [],
            },
          },
        });

        const { eventKey, signer } = await actor.createEvent({
          collection: COLLECTION.VERIFICATIONS,
          content,
        });

        const targets = [
          ...new Set([
            ...(requestFrom ? [requestFrom] : []),
            ...alsoRequestFrom,
          ]),
        ];

        if (targets.length > 0) {
          await addVerificationTargets(actor, eventKey, targets);
        }

        if (syncAfter) {
          // Refresh the creator's claim list concurrently with the sync since
          // the new events are already available locally in rs-core.
          invalidateQuery(client, ['claims-list', actor.identity]);

          // Push the claim and verification requests to servers.
          try {
            await actor.sync(SyncStrategy.PARTIAL_PUSH);
          } catch (e) {
            console.warn('Failed to push claim to servers:', e);
          }
        }

        return {
          id: eventKeyId(eventKey),
          identity: eventKey.identity,
          keyFingerprint: getKeyFingerprint(signer),
          sequence: eventKey.sequence.toString(),
        };
      } finally {
        setPending(false);
      }
    },
  };
}
