import { Pressable, type PressableProps } from 'react-native';
import {
  type ActionMenuItem,
  useActionMenuSheetStore,
} from './ActionMenuSheet';

export type ActionMenuProps = Pick<
  PressableProps,
  'children' | 'style' | 'hitSlop'
> & {
  items: (ActionMenuItem | false)[];
};

// TODO: switch the remaining DropdownMenu menus to ActionMenu:
// - src/features/post/toolbar/RepostButton.tsx
// - src/features/profile/ProfileMenu.tsx
// - src/features/calendar-events/view/CalendarEventMenu.tsx
// - src/features/calendar-events/view/CalendarEventShareMenu.tsx
// - src/features/verifications/claims/ClaimMenu.tsx
// - src/features/verifications/claims/ClaimVerifierMenu.tsx
export function ActionMenu({ items, ...triggerProps }: ActionMenuProps) {
  const openActionMenuSheet = useActionMenuSheetStore((s) => s.openFor);
  return (
    <Pressable {...triggerProps} onPress={() => openActionMenuSheet(items)} />
  );
}
