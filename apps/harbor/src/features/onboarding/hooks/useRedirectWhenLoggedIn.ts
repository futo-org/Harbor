import { usePolycentricSnapshot } from '@/src/common/lib/polycentric-hooks';
import { redirectIfLoggedIn } from '@/src/features/onboarding/redirectIfLoggedIn';
import { useEffect, useRef } from 'react';

/**
 * Redirects to the home page if the user is already logged in.
 * Useful in onboarding screens.
 */
export function useRedirectWhenLoggedIn(enabled: boolean) {
  const { client } = usePolycentricSnapshot();
  const alreadyCheckedRef = useRef(false);

  useEffect(() => {
    if (!enabled || alreadyCheckedRef.current) return;
    alreadyCheckedRef.current = true;
    void redirectIfLoggedIn(client);
  }, [enabled, client]);
}
