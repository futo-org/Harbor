import type {
  IdentityState,
  PolycentricActor,
  PolycentricClient,
} from '@polycentric/react-native-sdk';
import { createContext, useContext, useState } from 'react';

export interface PolycentricContextValue {
  client: PolycentricClient;
  isLoading: boolean;
  isReady: boolean;
  error: Error | null;
  currentIdentity: IdentityState | null;
  refreshCurrentIdentity: () => Promise<void>;
}

export const PolycentricContext = createContext<PolycentricContextValue | null>(
  null,
);

export function usePolycentricContext(): PolycentricContextValue {
  const ctx = useContext(PolycentricContext);
  if (!ctx)
    throw new Error(
      'usePolycentricContext must be used within PolycentricProvider',
    );
  return ctx;
}

export type PolycentricSnapshot = {
  readonly client: PolycentricClient;
  readonly actor: PolycentricActor | null;
};

/**
 * Snapshot the client and actor first encountered and return it.
 * Components that need to be reactive to identity changes should use the
 * context instead.
 */
export function usePolycentricSnapshot(): PolycentricSnapshot {
  const { client } = usePolycentricContext();

  const [snapshot] = useState<PolycentricSnapshot>(() => ({
    client,
    actor: client.currentActor,
  }));

  return snapshot;
}
