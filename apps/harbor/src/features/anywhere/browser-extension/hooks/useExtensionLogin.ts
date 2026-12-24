import type { v2 } from '@polycentric/react-native-sdk';
import { useCallback, useEffect, useState } from 'react';
import { usePolycentricContext } from '@/src/common/lib/polycentric-hooks/context';
import { isWeb } from '@/src/common/util/platform';
import { extractPairingInfo } from '@/src/features/identity-pairing/pairingCode';
import { onShellMessage, postToShell } from '../../lib/messaging';

/** Asks the Harbor tab for a pairing session to sign the extension in. */
export function useExtensionLogin(pageUrl: string | undefined) {
  const { currentIdentity, isLoading, isReady } = usePolycentricContext();
  const signedOut = isReady && !isLoading && !currentIdentity;
  const [session, setSession] = useState<v2.PairingInfo>();

  // Asked on every page change: the extension only passes it to a Harbor tab.
  // Not again after a cancel, until the page changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pageUrl re-asks
  useEffect(() => {
    if (!isWeb || window.parent === window || !signedOut) return;
    postToShell({ type: 'login-request' });
  }, [signedOut, pageUrl]);

  useEffect(() => {
    if (!isWeb || window.parent === window || !signedOut) return;
    return onShellMessage((message) => {
      // The first request can reach a tab that is still loading.
      if (message.type === 'login-ready') {
        postToShell({ type: 'login-request' });
      }
      if (message.type === 'login-cancel') setSession(undefined);
      if (message.type !== 'login-session') return;
      const info = extractPairingInfo(message.code);
      if (info) setSession((current) => current ?? info);
    });
  }, [signedOut]);

  return {
    session: signedOut ? session : undefined,
    cancel: useCallback(() => {
      setSession(undefined);
      // The Harbor tab stops offering to approve the key this dropped.
      postToShell({ type: 'login-cancel' });
    }, []),
  };
}
