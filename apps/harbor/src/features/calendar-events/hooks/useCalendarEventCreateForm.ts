import { useState } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { createCalendarEvent } from '../lib/calendar-actions';
import {
  type CalendarEventData,
  type CalendarEventForm,
  calendarEventFromForm,
  EMPTY_CALENDAR_EVENT_FORM,
} from '../lib/calendar-event';
import { useCoverPhoto } from './useCoverPhoto';

/** State and submit for the create event form */
export function useCalendarEventCreateForm() {
  const { actor, requireActor } = usePolycentric();
  const [form, setForm] = useState(EMPTY_CALENDAR_EVENT_FORM);
  const [error, setError] = useState<string | null>(null);
  const [isPending, setPending] = useState(false);
  const coverPhoto = useCoverPhoto(isPending, setError);

  const patch = (changes: Partial<CalendarEventForm>) => {
    setError(null);
    setForm((prev) => ({ ...prev, ...changes }));
  };

  const reset = () => {
    setForm(EMPTY_CALENDAR_EVENT_FORM);
    coverPhoto.reset();
    setError(null);
  };

  /** The created event, or null if it couldn't be created */
  const submit = async (): Promise<CalendarEventData | null> => {
    if (isPending) return null;

    const result = calendarEventFromForm(form, actor?.identity ?? '');

    if ('error' in result) {
      setError(result.error);

      return null;
    }

    setPending(true);

    try {
      const actor = requireActor();
      const [image] = await coverPhoto.resolveImageSets();

      return await createCalendarEvent(actor, {
        ...result.event,
        imageSet: image,
      });
    } catch (err) {
      console.error(err);
      setError("Couldn't create the event. Try again.");

      return null;
    } finally {
      setPending(false);
    }
  };

  const canSubmit =
    !!form.title.trim() &&
    !!form.date &&
    (form.allDay || !!form.startTime) &&
    !coverPhoto.isUploading;

  return {
    form,
    patch,
    coverPhoto,
    error,
    isPending,
    canSubmit,
    submit,
    reset,
  };
}
