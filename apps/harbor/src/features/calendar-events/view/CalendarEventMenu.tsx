import { Text } from '@/src/common/components/primitives/Text';
import DropdownMenu from '@/src/common/components/DropdownMenu';
import Icon from '@/src/common/components/Icon';
import { toast } from '@/src/common/components/toast/useToast';
import { Routes } from '@/src/common/constants/routes';
import { useCopyToClipboard } from '@/src/common/lib/useCopyToClipboard';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { Atoms } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import { Alert } from '@/src/common/util/Alert';
import { useReportSheetStore } from '@/src/features/moderation/report-sheet/useReportSheetStore';
import { useClaimLinkShareSheetStore } from '@/src/features/verifications/claims/link/ClaimLinkShareSheet';
import { attendanceClaimLink } from '@/src/features/verifications/claims/link/lib/claim-link';
import { router } from 'expo-router';
import { View } from 'react-native';
import { deleteCalendarEvent } from '../lib/calendar-actions';
import {
  type CalendarEventData,
  calendarEventLink,
} from '../lib/calendar-event';

type CalendarEventMenuProps = { event: CalendarEventData };

/** Links for everyone. Delete for the creator, report for everyone else */
export function CalendarEventMenu({ event }: CalendarEventMenuProps) {
  const { theme } = useTheme();
  const client = usePolycentric();
  const { identityKey } = useCurrentIdentity();
  const isHost = identityKey === event.identity;
  const openReportSheet = useReportSheetStore((s) => s.openFor);
  const openClaimLinkShareSheet = useClaimLinkShareSheetStore(
    (s) => s.openWith,
  );
  const { copyToClipboard } = useCopyToClipboard({ showToast: true });

  const onDeletePress = () => {
    Alert.alert('Delete this event?', "This can't be undone.", [
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteCalendarEvent(client, event.id);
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
    <DropdownMenu>
      <DropdownMenu.Trigger
        hitSlop={16}
        style={Atoms.outline_none}
        accessibilityLabel="Event options"
        testID="calendar-event-menu"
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
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        <DropdownMenu.Item
          onPress={() => copyToClipboard(calendarEventLink(event))}
          testID="calendar-event-copy-link"
        >
          <Icon name="copy" color="muted" size={16} />
          <Text fontWeight="bold">Copy link</Text>
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onPress={() =>
            openClaimLinkShareSheet({
              link: attendanceClaimLink(event),
              title: 'Attendance QR code',
              caption: event.title,
              hint: 'Scanning this opens a claim that they attended, ready to send.',
            })
          }
          testID="calendar-event-attendance-qr"
        >
          <Icon name="qrCode" color="muted" size={16} />
          <Text fontWeight="bold">Attendance QR code</Text>
        </DropdownMenu.Item>
        {isHost ? (
          <DropdownMenu.Item
            onPress={onDeletePress}
            testID="calendar-event-delete"
          >
            <Icon name="trashBin" color="danger" size={16} />
            <Text fontWeight="bold" color="danger">
              Delete
            </Text>
          </DropdownMenu.Item>
        ) : (
          <DropdownMenu.Item
            onPress={() => openReportSheet(event.id)}
            testID="calendar-event-report"
          >
            <Icon name="flag" color="muted" size={16} />
            <Text fontWeight="bold">Report</Text>
          </DropdownMenu.Item>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}
