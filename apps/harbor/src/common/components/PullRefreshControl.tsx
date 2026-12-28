import { type ComponentProps, useEffect, useState } from 'react';
import { RefreshControl } from 'react-native';

/** Keep the refresh-spinner up for a short while to indicate that it was successful. */
const MIN_PULL_REFRESH_MS = 500;

type PullRefreshControlProps = Omit<
  ComponentProps<typeof RefreshControl>,
  'refreshing'
> & {
  /** True while any refresh is in flight, not just pull-started ones. */
  refreshing: boolean;
};

/** A `RefreshControl` that only spins for a refresh its own pull started;
 *  refreshes triggered elsewhere (nav re-taps) stay silent. */
export function PullRefreshControl({
  refreshing,
  onRefresh,
  ...rest
}: PullRefreshControlProps) {
  const [pulling, setPulling] = useState(false);
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setHolding(false), MIN_PULL_REFRESH_MS);
    return () => clearTimeout(timer);
  }, [holding]);

  useEffect(() => {
    if (!refreshing && !holding) setPulling(false);
  }, [refreshing, holding]);

  return (
    <RefreshControl
      refreshing={pulling && (refreshing || holding)}
      onRefresh={() => {
        setPulling(true);
        setHolding(true);
        onRefresh?.();
      }}
      {...rest}
    />
  );
}
