import { createContext } from 'react';

/** The indices of a list's items that are on screen. */
export type ViewableItems = {
  subscribe: (listener: () => void) => () => void;
  has: (index: number) => boolean;
  set: (indices: Iterable<number>) => void;
};

export function createViewableItems(): ViewableItems {
  let viewable = new Set<number>();
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    has: (index) => viewable.has(index),
    set: (indices) => {
      viewable = new Set(indices);
      for (const listener of listeners) listener();
    },
  };
}

/** The list item being rendered, null outside a list. */
export const ListItemContext = createContext<{
  items: ViewableItems;
  index: number;
} | null>(null);
