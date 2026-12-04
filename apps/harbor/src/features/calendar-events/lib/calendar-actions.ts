import {
  COLLECTION,
  type PolycentricActor,
  v2,
} from '@polycentric/react-native-sdk';
import { eventKeyId } from '@/src/common/lib/polycentric-hooks/helpers';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import useCalendarStore from '../hooks/useCalendarStore';
import {
  type CalendarEventData,
  decodeCalendarEventBundle,
} from './calendar-event';
import { calendarQueryKeys, eventKeyFromId } from './calendar-queries';
import { listOwnRsvps } from './own-events';

type RsvpStatus = v2.CalendarEventRsvpStatus;

export async function createCalendarEvent(
  actor: PolycentricActor,
  event: Omit<v2.CalendarEvent, 'id'>,
): Promise<CalendarEventData> {
  const { signedEvent, contentBytes } = await actor.createEvent({
    collection: COLLECTION.CALENDAR,
    content: v2.Content.create({
      contentBody: {
        oneofKind: 'calendarEvent',
        calendarEvent: { ...event, id: randomId() },
      },
    }),
  });

  const created = decodeCalendarEventBundle(
    v2.EventBundle.create({
      signedEvent,
      serializedContent: { contentBytes },
    }),
  );

  if (!created) throw new Error("Couldn't read the new event.");

  afterChange(actor);

  return created;
}

export async function deleteCalendarEvent(
  actor: PolycentricActor,
  eventId: string,
): Promise<void> {
  await deleteByKey(actor, eventKeyFromId(eventId));

  afterChange(actor);
}

/** RSVP to an event. null withdraws it */
export async function setRsvp(
  actor: PolycentricActor,
  eventId: string,
  status: RsvpStatus | null,
): Promise<void> {
  const self = actor.identity;

  // RSVPs aren't edited. Delete the old ones, then create a new one
  for (const { event, content } of listOwnRsvps(actor.client, self)) {
    const isForEvent =
      !!content.eventKey && eventKeyId(content.eventKey) === eventId;

    if (isForEvent && event.key) await deleteByKey(actor, event.key);
  }

  if (status !== null) {
    await actor.createEvent({
      collection: COLLECTION.CALENDAR,
      content: v2.Content.create({
        contentBody: {
          oneofKind: 'calendarEventRsvp',
          calendarEventRsvp: { eventKey: eventKeyFromId(eventId), status },
        },
      }),
    });
  }

  afterChange(actor);
}

/** Show the change now, then sync and refetch from the servers */
function afterChange(actor: PolycentricActor) {
  useCalendarStore.getState().refreshOwn(actor.client);

  void actor
    .sync()
    // Saved locally. The next sync will retry
    .catch((err) => console.warn('calendar sync failed:', err))
    .finally(() => invalidateQuery(actor.client, calendarQueryKeys.all));
}

function deleteByKey(actor: PolycentricActor, eventKey: v2.EventKey) {
  return actor.createEvent({
    collection: COLLECTION.CALENDAR,
    content: v2.Content.create({
      contentBody: { oneofKind: 'delete', delete: { eventKey } },
    }),
  });
}

function randomId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
