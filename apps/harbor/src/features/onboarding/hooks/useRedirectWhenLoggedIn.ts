import { useEffect, useRef } from 'react';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { redirectIfLoggedIn } from '@/src/features/onboarding/redirectIfLoggedIn';

/**
 * Redirects to the home page if the user is already logged in.
 * Useful in onboarding screens.
 */
export function useRedirectWhenLoggedIn(enabled: boolean) {
  const { client } = usePolycentric();
  const alreadyCheckedRef = useRef(false);

  useEffect(() => {
    if (!enabled || alreadyCheckedRef.current) return;
    alreadyCheckedRef.current = true;
    void redirectIfLoggedIn(client);
  }, [enabled, client]);
}
