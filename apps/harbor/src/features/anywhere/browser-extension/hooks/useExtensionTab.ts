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

/** The page the extension reports, or that the tab's page awaits the user's approval. */
type ExtensionTabState = { tab?: ExtensionTab; isPending?: boolean };

/**
 * The tab the extension reports. Kept in state, not route params: the
 * router's decoding corrupts escaped addresses.
 */
export function useExtensionTab(): ExtensionTabState {
  const [state, setState] = useState<ExtensionTabState>({});

  // The panel stays mounted under a thread opened from it.
  const current = useRef({ state, focused: true });
  current.current = {
    state,
    focused: usePathname() === Routes.tabs.anywhere.browserExtension.panel,
  };

  useEffect(() => {
    if (!isWeb || window.parent === window) return;
    const unsubscribe = onShellMessage((message) => {
      if (message.type !== 'url' && message.type !== 'pending') return;
      const next: ExtensionTabState =
        message.type === 'pending'
          ? { isPending: true }
          : {
              tab: {
                url: message.url ?? '',
                title: message.title ?? '',
                description: message.description,
                image: message.image,
                sitePath: message.sitePath,
              },
            };
      const { state: last, focused } = current.current;
      if (JSON.stringify(next) === JSON.stringify(last)) return;
      setState(next);
      // A thread opened from here belongs to the page that was left.
      if (!focused && (next.tab?.url ?? '') !== (last.tab?.url ?? '')) {
        router.dismissTo(Routes.tabs.anywhere.browserExtension.panel);
      }
    });
    postToShell({ type: 'ready' });
    return unsubscribe;
  }, []);

  return state;
}
