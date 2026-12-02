import type {
  IdentityState,
  PolycentricActor,
  PolycentricClient,
} from '@polycentric/react-native-sdk';
import { createContext, useContext, useMemo, useState } from 'react';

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

export type UsePolycentricOpts = {
  /**
   * Whether to capture the result from the first render and continue returning
   * it in future renders.
   */
  snapshot?: boolean;
};

export type UsePolycentricHookResult = {
  /**
   * The polycentric client in the polycentric context.
   * Unlikely to change.
   */
  client: PolycentricClient;

  /**
   * The current actor from the client.
   * This will change any time the user switches identity if snapshotting is
   * disabled.
   */
  actor: PolycentricActor | null;

  /** Return `actor` or throw an error if it's null. */
  requireActor: () => PolycentricActor;
};

/** Derive hook result from the current context value */
function fromContext({
  client,
}: PolycentricContextValue): UsePolycentricHookResult {
  const actor = client.currentActor;

  return {
    client,
    actor,
    requireActor: () => {
      if (!actor) throw new Error('No active identity');
      return actor;
    },
  };
}

/**
 * Provides access to the polycentric client.
 */
export function usePolycentric({
  snapshot = true,
}: UsePolycentricOpts = {}): UsePolycentricHookResult {
  const context = usePolycentricContext();

  const [snapshotted] = useState<UsePolycentricHookResult>(() =>
    fromContext(context),
  );

  const latest = useMemo(() => fromContext(context), [context]);
  return snapshot ? snapshotted : latest;
}
