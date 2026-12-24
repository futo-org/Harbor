import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ActionMenu } from '@/src/common/components/ActionMenu/ActionMenu';
import Icon from '@/src/common/components/Icon';
import { toast } from '@/src/common/components/toast/useToast';
import { Routes } from '@/src/common/constants/routes';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { useCopyToClipboard } from '@/src/common/lib/useCopyToClipboard';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { Alert } from '@/src/common/util/Alert';
import { useReportSheetStore } from '@/src/features/moderation/report-sheet/useReportSheetStore';
import { useClaimLinkShareSheetStore } from '@/src/features/verifications/claims/link/ClaimLinkShareSheet';
import { attendanceClaimLink } from '@/src/features/verifications/claims/link/lib/claim-link';
import { CalendarEventCreateSheet } from '../create/CalendarEventCreateSheet';
import { deleteCalendarEvent } from '../lib/calendar-actions';
import {
  type CalendarEventData,
  calendarEventLink,
} from '../lib/calendar-event';

type CalendarEventMenuProps = { event: CalendarEventData };

/** Links and clone for everyone. Delete for the creator, report for everyone else */
export function CalendarEventMenu({ event }: CalendarEventMenuProps) {
  const { theme } = useTheme();
  const { actor, requireActor } = usePolycentric();
  const isHost = actor?.identity === event.identity;
  const openReportSheet = useReportSheetStore((s) => s.openFor);
  const openClaimLinkShareSheet = useClaimLinkShareSheetStore(
    (s) => s.openWith,
  );
  const { copyToClipboard } = useCopyToClipboard({ showToast: true });
  const [cloneOpen, setCloneOpen] = useState(false);

  const onDeletePress = () => {
    Alert.alert('Delete this event?', "This can't be undone.", [
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            const actor = requireActor();

            await deleteCalendarEvent(actor, event.id);
            toast.success('Event deleted');

            if (router.canGoBack()) router.back();
            else router.navigate(Routes.tabs.calendarEvents);
          } catch (err) {
            console.error(err);
            toast.error("Couldn't delete the event. Try again.");
          }
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return (
    <>
      <ActionMenu
        hitSlop={16}
        style={Atoms.outline_none}
        accessibilityLabel="Event options"
        items={[
          {
            label: 'Copy link',
            icon: 'copy',
            onPress: () => copyToClipboard(calendarEventLink(event)),
          },
          {
            label: 'Attendance QR code',
            icon: 'qrCode',
            onPress: () =>
              openClaimLinkShareSheet({
                link: attendanceClaimLink(event),
                title: 'Attendance QR code',
                caption: event.title,
                hint: 'Scanning this opens a claim that they attended, ready to send.',
              }),
          },
          {
            label: 'Clone',
            icon: 'copy',
            onPress: () => setCloneOpen(true),
          },
          isHost && {
            label: 'Delete',
            icon: 'trashBin',
            destructive: true,
            onPress: onDeletePress,
          },
          !isHost && {
            label: 'Report',
            icon: 'flag',
            onPress: () => openReportSheet(event.id),
          },
        ]}
      >
        {({ pressed, hovered }) => (
          <View
            style={[
              Atoms.p_xs,
              Atoms.rounded_full,
              Atoms.overflow_hidden,
              (hovered || pressed) && theme.atoms.box.raised.bg,
            ]}
          >
            <Icon name="dotsVertical" color="muted" size={20} />
          </View>
        )}
      </ActionMenu>
      <CalendarEventCreateSheet
        open={cloneOpen}
        onClose={() => setCloneOpen(false)}
        source={event}
      />
    </>
  );
}
