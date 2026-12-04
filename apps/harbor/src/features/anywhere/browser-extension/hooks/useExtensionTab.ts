import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Routes } from '@/src/common/constants/routes';
import { isWeb } from '@/src/common/util/platform';
import { onShellMessage, postToShell } from '../../lib/messaging';

/** The browser tab the extension is open beside. */
export type ExtensionTab = {
  url: string;
  title: string;
  /** As the page describes itself, where the extension can read it. */
  description?: string;
  image?: string;
  /** Its path, when it is on the Harbor site. */
  sitePath?: string;
};

/**
 * The tab the extension reports. Kept in state, not route params: the
 * router's decoding corrupts escaped addresses.
 */
export function useExtensionTab(): ExtensionTab | undefined {
  const [tab, setTab] = useState<ExtensionTab>();

  // The panel stays mounted under a thread opened from it.
  const current = useRef({ tab, focused: true });
  current.current = {
    tab,
    focused: usePathname() === Routes.tabs.anywhere.browserExtension.panel,
  };

  useEffect(() => {
    if (!isWeb || window.parent === window) return;
    const unsubscribe = onShellMessage((message) => {
      if (message.type !== 'url') return;
      const next = {
        url: message.url ?? '',
        title: message.title ?? '',
        description: message.description,
        image: message.image,
        sitePath: message.sitePath,
      };
      const { tab: last, focused } = current.current;
      if (JSON.stringify(next) === JSON.stringify(last)) return;
      setTab(next);
      // A thread opened from here belongs to the page that was left.
      if (!focused && next.url !== (last?.url ?? '')) {
        router.dismissTo(Routes.tabs.anywhere.browserExtension.panel);
      }
    });
    postToShell({ type: 'ready' });
    return unsubscribe;
  }, []);

  return tab;
}
