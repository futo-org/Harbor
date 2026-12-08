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
   * Whether to capture the first result with a non-null actor and return that
   * for all future renders.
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

  const [snapshotted, setSnapshotted] = useState<UsePolycentricHookResult>(() =>
    fromContext(context),
  );

  const latest = useMemo(() => fromContext(context), [context]);

  // If we logged in since the last snapshot was taken,
  // then apply that change immediately.
  if (snapshot && snapshotted.actor === null && latest.actor !== null) {
    setSnapshotted(latest);
  }

  return snapshot ? snapshotted : latest;
}
