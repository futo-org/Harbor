import { type ReactNode, useEffect } from 'react';
import { requireIdentity } from '@/src/common/lib/authGate';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import ExploreScreen from '@/src/features/feed/ExploreScreen';

/** An account-only screen. Logged out, opens the auth gate over explore. */
export function AuthGateScreen({ children }: { children: ReactNode }) {
  const { hasIdentity } = useCurrentIdentity();

  useEffect(() => {
    if (!hasIdentity) requireIdentity().catch(() => {});
  }, [hasIdentity]);

  return hasIdentity ? children : <ExploreScreen />;
}
