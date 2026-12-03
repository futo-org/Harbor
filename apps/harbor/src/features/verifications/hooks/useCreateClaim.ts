import { COLLECTION, SyncStrategy, v2 } from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import {
  eventKeyId,
  getKeyFingerprint,
} from '@/src/common/lib/polycentric-hooks/helpers';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import { useClaimCreateOptions } from '../claims/create/ClaimCreateContext';
import { encodeFieldValue, serializeSchema } from '../utils/schemas';
import { publishVerificationTarget } from './useRequestVerification';

// Identifies a created claim event for routing to its view.
export interface ClaimRef {
  // Hex-encoded event key (`DecodedClaim.id`).
  id: string;
  identity: string;
  keyFingerprint: string;
  sequence: string;
}

export default function useCreateClaim() {
  const client = usePolycentric();
  const { identityKey } = useCurrentIdentity();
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
    }: {
      schema: v2.VerificationSchema;
      values: Record<string, string>;
      images?: v2.ImageSet[];
      // More identities to request verification from, e.g. an event's hosts.
      alsoRequestFrom?: string[];
    }): Promise<ClaimRef> => {
      if (isPending) {
        throw 'Already pending';
      }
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
              images,
            },
          },
        });

        const { eventKey, signer } = await client.createEvent({
          collection: COLLECTION.VERIFICATIONS,
          content,
        });

        try {
          await client.sync(SyncStrategy.PARTIAL_PUSH);
        } catch (err) {
          console.error(err);
        }

        // The same sync below delivers both events.
        const targets = [
          ...new Set([
            ...(requestFrom ? [requestFrom] : []),
            ...alsoRequestFrom,
          ]),
        ];

        if (targets.length > 0) {
          await publishVerificationTarget(client, eventKey, targets);
        }

        // Delivery to servers is best-effort — the claim is already saved
        // locally and will be pushed on the next sync if this fails.
        try {
          await client.sync(SyncStrategy.PARTIAL_PUSH);
        } catch (e) {
          console.warn('Failed to push claim to servers:', e);
        }

        // Refresh the creator's claim list so the new claim shows up.
        if (identityKey) {
          invalidateQuery(client, ['claims-list', identityKey]);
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
