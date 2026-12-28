import { type Href, router } from 'expo-router';
import { useEffect, useRef } from 'react';

// Whether the current route was opened by an in-app tap, meaning there is a
// real place to return to, as opposed to a cold load of its URL (refresh,
// shared link). Back and close handlers can't tell the two apart via
// `router.canGoBack()`: the root stack anchors on the tabs, so even a cold
// load synthesizes history and canGoBack() reads true, and backing up would
// land on the feed instead of the route's parent.
let returnAvailable = false;

/** Navigate to a route, marking that close can return to the current screen. */
export function openWithReturn(href: Href) {
  markReturnAvailable();
  router.navigate(href);
}

/** Mark that close can return to the current screen, for links that navigate on their own. */
export function markReturnAvailable() {
  returnAvailable = true;
}

/**
 * Whether this screen was reached via {@link openWithReturn} or a link that
 * called {@link markReturnAvailable}. Consumes the bit on mount so a later
 * cold load in the same JS context doesn't inherit it.
 */
export function useCanReturn(): boolean {
  const canReturn = useRef(returnAvailable);
  useEffect(() => {
    returnAvailable = false;
  }, []);
  return canReturn.current;
}
