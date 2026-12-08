import type * as DropdownMenuPrimitive from '@rn-primitives/dropdown-menu';
import { Slot } from '@rn-primitives/slot';
import { Pressable, type PressableProps } from 'react-native';
import {
  type ActionMenuItem,
  useActionMenuSheetStore,
} from './ActionMenuSheet';

export type ActionMenuProps = Pick<
  PressableProps,
  'children' | 'style' | 'hitSlop'
> &
  // Dropdown placement on web, ignored by the native sheet
  Pick<DropdownMenuPrimitive.ContentProps, 'align' | 'side'> & {
    asChild?: boolean;
    items: (ActionMenuItem | false)[];
  };

// TODO: switch the remaining DropdownMenu menus to ActionMenu:
// - src/features/post/toolbar/RepostButton.tsx
// - src/features/profile/ProfileMenu.tsx
// - src/features/calendar-events/view/CalendarEventMenu.tsx
// - src/features/calendar-events/view/CalendarEventShareMenu.tsx
// - src/features/verifications/claims/ClaimMenu.tsx
// - src/features/verifications/claims/ClaimVerifierMenu.tsx
export function ActionMenu({
  items,
  asChild,
  align: _align,
  side: _side,
  ...triggerProps
}: ActionMenuProps) {
  const openActionMenuSheet = useActionMenuSheetStore((s) => s.openFor);
  const Trigger = asChild ? Slot : Pressable;

  return (
    <Trigger {...triggerProps} onPress={() => openActionMenuSheet(items)} />
  );
}
