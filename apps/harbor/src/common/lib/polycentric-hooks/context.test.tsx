import type {
  PolycentricActor,
  PolycentricClient,
} from '@polycentric/react-native-sdk';
import { render } from '@testing-library/react-native';
import { useLayoutEffect } from 'react';
import {
  PolycentricContext,
  type PolycentricContextValue,
  type UsePolycentricHookResult,
  usePolycentric,
} from './context';

// Mock actors for testing
const A = { identity: 'A' } as unknown as PolycentricActor;
const B = { identity: 'B' } as unknown as PolycentricActor;

/**
 * A stable fake client whose current actor changes between steps.
 * Each step should get a new context value.
 */
function makeHarness() {
  const client = { currentActor: null } as {
    currentActor: PolycentricActor | null;
  };

  const contextFor = (
    actor: PolycentricActor | null,
  ): PolycentricContextValue => {
    client.currentActor = actor;
    return {
      client: client as unknown as PolycentricClient,
      isLoading: false,
      isReady: true,
      error: null,
      currentIdentity: null,
      refreshCurrentIdentity: async () => {},
    };
  };

  return { contextFor };
}

/** Records the hook result of every commit. */
function Probe({
  snapshot,
  log,
}: {
  snapshot?: boolean;
  log: UsePolycentricHookResult[];
}) {
  const result = usePolycentric(
    snapshot === undefined ? undefined : { snapshot },
  );

  useLayoutEffect(() => {
    log.push(result);
  });

  return null;
}

/** The render tree for each test. */
function tree(
  value: PolycentricContextValue,
  log: UsePolycentricHookResult[],
  opts: { snapshot?: boolean; key?: string } = {},
) {
  return (
    <PolycentricContext.Provider value={value}>
      <Probe key={opts.key} snapshot={opts.snapshot} log={log} />
    </PolycentricContext.Provider>
  );
}

/**
 * Assert the `actor` and `requireActor()` output of every commit so far.
 */
function expectActors(
  log: UsePolycentricHookResult[],
  expected: (PolycentricActor | null)[],
) {
  expect(log).toHaveLength(expected.length);

  log.forEach((result, i) => {
    const actor = expected[i];
    expect(result.actor).toBe(actor);

    if (actor === null) {
      expect(() => result.requireActor()).toThrow('No active identity');
    } else {
      expect(result.requireActor()).toBe(actor);
    }
  });
}

/**
 * For each value in `actors`, render with a context using that actor and
 * check results.
 */
async function runSteps(
  actors: (PolycentricActor | null)[],
  expected: (PolycentricActor | null)[],
  opts: { snapshot?: boolean } = {},
) {
  const { contextFor } = makeHarness();
  const log: UsePolycentricHookResult[] = [];

  const [first, ...rest] = actors;
  const { rerender } = await render(tree(contextFor(first ?? null), log, opts));
  expectActors(log, expected.slice(0, 1));

  for (const [i, actor] of rest.entries()) {
    await rerender(tree(contextFor(actor), log, opts));
    expectActors(log, expected.slice(0, i + 2));
  }
}

describe('usePolycentric', () => {
  it('always returns the latest actor in the same commit with snapshot disabled', async () => {
    await runSteps([null, A, B, null, A], [null, A, B, null, A], {
      snapshot: false,
    });
  });

  it('keeps actor A after switching to B by default', async () => {
    await runSteps([A, B], [A, A]);
  });

  it('keeps actor A after switching to null', async () => {
    await runSteps([A, null], [A, A], { snapshot: true });
  });

  it('picks up actor A in the first commit after logging in from null', async () => {
    await runSteps([null, A], [null, A], { snapshot: true });
  });

  it('keeps actor A through A -> null -> B', async () => {
    await runSteps([A, null, B], [A, A, A], { snapshot: true });
  });

  it('keeps actor A through null -> A -> B', async () => {
    await runSteps([null, A, B], [null, A, A], { snapshot: true });
  });

  it('picks up actor A after a context update that stays null', async () => {
    await runSteps([null, null, A], [null, null, A], { snapshot: true });
  });

  it('takes a fresh snapshot on remount', async () => {
    const { contextFor } = makeHarness();
    const log: UsePolycentricHookResult[] = [];
    const opts = { snapshot: true };

    const { rerender } = await render(
      tree(contextFor(A), log, { ...opts, key: '1' }),
    );

    expectActors(log, [A]);

    await rerender(tree(contextFor(B), log, { ...opts, key: '1' }));
    expectActors(log, [A, A]);

    await rerender(tree(contextFor(B), log, { ...opts, key: '2' }));
    expectActors(log, [A, A, B]);

    await rerender(tree(contextFor(A), log, { ...opts, key: '2' }));
    expectActors(log, [A, A, B, B]);
  });
});
