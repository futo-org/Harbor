import { type RefObject, useContext, useSyncExternalStore } from 'react';
import type { ViewInstance } from 'react-native';
import { ListItemContext } from '@/src/common/components/List/viewable-items';

const subscribeToNothing = () => () => {};

/** Whether the view's list item is on screen; true outside a list. */
export function useOnScreen(_ref: RefObject<ViewInstance | null>): boolean {
  const item = useContext(ListItemContext);
  return useSyncExternalStore(
    item?.items.subscribe ?? subscribeToNothing,
    () => item?.items.has(item.index) ?? true,
  );
}
