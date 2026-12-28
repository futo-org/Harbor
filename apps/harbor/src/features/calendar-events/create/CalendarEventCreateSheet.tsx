import { router } from 'expo-router';
import { useRef } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  type TextInputInstance,
} from 'react-native';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import { useToast } from '@/src/common/components/toast/useToast';
import { Routes } from '@/src/common/constants/routes';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { useCalendarEventCreateForm } from '../hooks/useCalendarEventCreateForm';
import type { CalendarEventData } from '../lib/calendar-event';
import { CalendarEventFormFields } from './CalendarEventFormFields';

type CalendarEventCreateSheetProps = {
  open: boolean;
  onClose: () => void;
  /** Event to copy into the form */
  source?: CalendarEventData;
};

/** Sheet for creating an event */
export function CalendarEventCreateSheet({
  open,
  onClose,
  source,
}: CalendarEventCreateSheetProps) {
  const { theme } = useTheme();
  const toast = useToast();

  const {
    form,
    patch,
    coverPhoto,
    error,
    isPending,
    canSubmit,
    submit,
    reset,
  } = useCalendarEventCreateForm(source);

  const titleRef = useRef<TextInputInstance>(null);

  // Sheet stays mounted when closed, so reset
  const close = () => {
    onClose();
    reset();
  };

  const create = async () => {
    const created = await submit();
    if (!created) return;

    toast.success('Event created');
    close();

    router.navigate(
      Routes.tabs.calendarEvent(
        created.identity,
        created.keyFingerprint,
        created.sequence,
      ),
    );
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      detents={[1]}
      onPresented={() => titleRef.current?.focus()}
      header={
        <Sheet.Header
          title={source ? 'Clone event' : 'New event'}
          onClose={close}
          disabled={isPending}
          right={
            isPending ? (
              <ActivityIndicator
                size="small"
                color={theme.colors.accent}
                accessibilityLabel="Creating event"
              />
            ) : (
              <Button
                title="Create"
                variant="primary"
                size="sm"
                testID="calendar-event-create-submit"
                disabled={!canSubmit}
                onPress={() => void create()}
              />
            )
          }
        />
      }
    >
      <Sheet.Content scrollable={false} style={{ padding: 0 }}>
        {/* RN's ScrollView, so TrueSheet finds it to pin and inset. */}
        <ScrollView
          style={Atoms.flex_1}
          contentContainerStyle={[Atoms.p_lg, Atoms.gap_md]}
          keyboardShouldPersistTaps="handled"
        >
          <CalendarEventFormFields
            form={form}
            onChange={patch}
            coverPhoto={coverPhoto}
            disabled={isPending}
            titleRef={titleRef}
          />
          {error ? (
            <Text variant="body" color="danger">
              {error}
            </Text>
          ) : null}
        </ScrollView>
      </Sheet.Content>
    </Sheet>
  );
}
