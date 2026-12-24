import {
  COLLECTION,
  type PolycentricActor,
  SyncStrategy,
  v2,
} from '@polycentric/react-native-sdk';

/** Publishes a report on `eventKey` from `actor`. */
export async function publishReport(
  actor: PolycentricActor,
  eventKey: v2.EventKey,
  category: v2.ReportCategory,
  additionalInfo: string,
): Promise<void> {
  const content = v2.Content.create({
    contentBody: {
      oneofKind: 'report',
      report: { eventKey, category, additionalInfo },
    },
  });

  await actor.createEvent({ collection: COLLECTION.REPORTS, content });

  // Delivery to servers is best-effort — the report is already saved
  // locally and will be pushed on the next sync if this fails.
  try {
    await actor.sync(SyncStrategy.PARTIAL_PUSH);
  } catch (e) {
    console.warn('Failed to push report to servers:', e);
  }
}
