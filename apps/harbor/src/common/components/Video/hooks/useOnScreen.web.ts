import { type RefObject, useEffect, useState } from 'react';
import type { ViewInstance } from 'react-native';

/** How much of a view must be inside the viewport. */
const VISIBLE_RATIO = 0.5;

// One observer shared by every observed view.
const listeners = new WeakMap<Element, (onScreen: boolean) => void>();
let observer: IntersectionObserver | undefined;

function observe(node: Element, listener: (onScreen: boolean) => void) {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        listeners.get(entry.target)?.(
          entry.isIntersecting && entry.intersectionRatio >= VISIBLE_RATIO,
        );
      }
    },
    { threshold: VISIBLE_RATIO },
  );
  listeners.set(node, listener);
  observer.observe(node);
  return () => {
    listeners.delete(node);
    observer?.unobserve(node);
  };
}

/** Whether at least half of the view is inside the viewport. */
export function useOnScreen(ref: RefObject<ViewInstance | null>): boolean {
  const [onScreen, setOnScreen] = useState(false);

  useEffect(() => {
    // On web the ref of a `View` is its DOM element.
    const node = ref.current as unknown as Element | null;
    return node ? observe(node, setOnScreen) : undefined;
  }, [ref]);

  return onScreen;
}
