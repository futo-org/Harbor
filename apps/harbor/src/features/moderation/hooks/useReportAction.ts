import { v2 } from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { hexToBytes } from '@/src/common/lib/polycentric-hooks/helpers';
import { publishReport } from '../lib/publish-report';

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

      try {
        await publishReport(
          actor,
          v2.EventKey.fromBinary(hexToBytes(eventId)),
          category,
          additionalInfo,
        );
      } finally {
        setPending(false);
      }
    },
  };
}
