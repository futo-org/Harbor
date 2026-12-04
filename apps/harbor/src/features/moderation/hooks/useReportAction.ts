import { COLLECTION, SyncStrategy, v2 } from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { hexToBytes } from '@/src/common/lib/polycentric-hooks/helpers';

export default function useReportAction() {
  const { requireActor } = usePolycentric();

  const [isPending, setPending] = useState<boolean>(false);

  return {
    isPending,
    submit: async ({
      eventId,
      category,
      additionalInfo,
    }: {
      eventId: string;
      category: v2.ReportCategory;
      additionalInfo: string;
    }) => {
      if (isPending) {
        throw 'Already pending';
      }
      const actor = requireActor();
      setPending(true);

      const eventKey = v2.EventKey.fromBinary(hexToBytes(eventId));
      const content = v2.Content.create({
        contentBody: {
          oneofKind: 'report',
          report: {
            eventKey,
            category,
            additionalInfo,
          },
        },
      });

      await actor.createEvent({ collection: COLLECTION.REPORTS, content });

      // Delivery to servers is best-effort — the report is already saved
      // locally and will be pushed on the next sync if this fails.
      try {
        await actor.sync(SyncStrategy.PARTIAL_PUSH);
      } catch (e) {
        console.warn('Failed to push report to servers:', e);
      } finally {
        setPending(false);
      }
    },
  };
}
