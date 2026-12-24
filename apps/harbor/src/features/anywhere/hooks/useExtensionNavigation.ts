import { type Href, router } from 'expo-router';
import { useEffect } from 'react';
import { safeReturnTo } from '@/src/common/constants/routes';
import { isWeb } from '@/src/common/util/platform';
import { onContentScriptMessage } from '../lib/messaging';

/**
 * Lets the browser extension move the Harbor tab it is open beside to
 * another page of the site, as a link in the app would.
 */
export function useExtensionNavigation() {
  useEffect(() => {
    if (!isWeb || window.parent !== window) return;
    return onContentScriptMessage((message) => {
      if (message.type !== 'navigate') return;
      const path = safeReturnTo(message.path);
      if (path) router.navigate(path as Href);
    });
  }, []);
}
