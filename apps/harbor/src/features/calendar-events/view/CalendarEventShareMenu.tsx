import { ActionMenu } from '@/src/common/components/ActionMenu/ActionMenu';
import { openCompose } from '@/src/common/constants/routes';
import { canShareUrl, nativeShareUrl } from '@/src/common/util/nativeShareUrl';
import PostActionButton from '@/src/features/post/toolbar/PostActionButton';
import {
  type CalendarEventData,
  calendarEventLink,
} from '../lib/calendar-event';

type CalendarEventShareMenuProps = {
  event: CalendarEventData;
};

/** Quote or share link, same as the repost button on posts */
export function CalendarEventShareMenu({ event }: CalendarEventShareMenuProps) {
  return (
    <ActionMenu
      asChild
      align="end"
      side="top"
      items={[
        {
          label: 'Quote',
          icon: 'quote',
          onPress: () => openCompose({ quote: event.id }),
        },
        canShareUrl && {
          label: 'Share link',
          icon: 'share',
          onPress: () => nativeShareUrl(calendarEventLink(event)),
        },
      ]}
    >
      <PostActionButton
        icon="repost"
        accessibilityLabel="Quote or share"
        testID="calendar-event-share-menu"
      />
    </ActionMenu>
  );
}
