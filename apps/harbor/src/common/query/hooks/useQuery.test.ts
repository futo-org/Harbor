jest.mock('@polycentric/react-native-sdk', () => ({
  FetchMode: {
    Default: 'Default',
    OfflineFirst: 'OfflineFirst',
    OfflineOnly: 'OfflineOnly',
  },
  QueryStatus: { Loading: 'Loading', Success: 'Success', Error: 'Error' },
}));
jest.mock('../../components/toast/useToast', () => ({
  ...jest.requireActual('../../components/toast/useToast'),
  toast: { warning: jest.fn() },
}));
jest.mock('../../lib/polycentric-hooks/context', () => ({
  usePolycentric: jest.fn(),
}));

import { FetchMode, QueryStatus } from '@polycentric/react-native-sdk';
import { useQueryStore } from './useQuery';

type Observer = {
  next: (result: {
    data?: Uint8Array;
    status: QueryStatus;
    successfulServers: number;
    pendingServers: number;
  }) => void;
  error: (message: string) => void;
  complete: () => void;
};

const fetchQuery = jest.fn();
let observers: Observer[] = [];
const client = {
  core: {
    fetchQuery,
    invalidateQuery: jest.fn(),
  },
  currentActor: null,
  seedServers: [],
  resolveServersFor: () => [],
} as never;

const KEY = 'profile\0abc';
const DATA = new Uint8Array([1, 2, 3]);

function args(fetchMode: FetchMode) {
  return {
    client,
    queryKey: ['profile', 'abc'],
    query: {} as never,
    opts: { fetchMode } as never,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  observers = [];
  fetchQuery.mockImplementation(() => ({
    subscribe: (observer: Observer) => {
      observers.push(observer);
      return { unsubscribe: jest.fn() };
    },
  }));
  useQueryStore.setState({ queries: new Map(), subscriptions: new Map() });
});

function latest(): Observer {
  return observers[observers.length - 1] as Observer;
}

function seed() {
  useQueryStore.getState().subscribe(KEY, args(FetchMode.Default));
  latest().next({
    data: DATA,
    status: QueryStatus.Success,
    successfulServers: 1,
    pendingServers: 0,
  });
  expect(useQueryStore.getState().queries.get(KEY)?.data).toBe(DATA);
}

describe('useQueryStore data retention', () => {
  it('keeps existing data when every server fails on an empty cache', () => {
    seed();
    latest().next({
      data: undefined,
      status: QueryStatus.Error,
      successfulServers: 0,
      pendingServers: 0,
    });
    const entry = useQueryStore.getState().queries.get(KEY);
    expect(entry?.data).toBe(DATA);
    expect(entry?.status).toBe(QueryStatus.Error);
  });

  it('does not let an offline-only read replace server data', () => {
    seed();
    useQueryStore.getState().unsubscribe(KEY);

    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineOnly));
    latest().next({
      data: new Uint8Array([]),
      status: QueryStatus.Success,
      successfulServers: 0,
      pendingServers: 0,
    });
    expect(useQueryStore.getState().queries.get(KEY)?.data).toBe(DATA);
  });

  it('accepts a non-empty local read over existing data', () => {
    seed();
    const local = new Uint8Array([4, 5]);
    latest().next({
      data: local,
      status: QueryStatus.Success,
      successfulServers: 0,
      pendingServers: 0,
    });
    expect(useQueryStore.getState().queries.get(KEY)?.data).toBe(local);
  });

  it('accepts server data over existing data', () => {
    seed();
    const fresh = new Uint8Array([9]);
    latest().next({
      data: fresh,
      status: QueryStatus.Success,
      successfulServers: 1,
      pendingServers: 0,
    });
    expect(useQueryStore.getState().queries.get(KEY)?.data).toBe(fresh);
  });

  it('accepts a local snapshot when nothing is held yet', () => {
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineOnly));
    latest().next({
      data: DATA,
      status: QueryStatus.Success,
      successfulServers: 0,
      pendingServers: 0,
    });
    expect(useQueryStore.getState().queries.get(KEY)?.data).toBe(DATA);
  });
});

describe('useQueryStore hot reload', () => {
  it('mirrors cached queries onto globalThis for the next module instance', () => {
    seed();
    const mirrored = (
      globalThis as { __polycentricQueryCache?: Map<string, unknown> }
    ).__polycentricQueryCache;
    expect(mirrored).toBe(useQueryStore.getState().queries);
    expect(mirrored?.get(KEY)).toBeDefined();
  });
});

describe('useQueryStore recovery', () => {
  it('retries against the servers when a consumer joins an errored empty entry', () => {
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineOnly));
    latest().next({
      data: undefined,
      status: QueryStatus.Error,
      successfulServers: 0,
      pendingServers: 0,
    });
    expect(fetchQuery).toHaveBeenCalledTimes(1);

    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineOnly));
    expect(fetchQuery).toHaveBeenCalledTimes(2);
    expect(fetchQuery.mock.calls[1]?.[2]).toMatchObject({
      fetchMode: FetchMode.Default,
    });
    expect(useQueryStore.getState().queries.get(KEY)?.status).toBe(
      QueryStatus.Loading,
    );
  });

  it('leaves a healthy subscription alone for offline-only consumers', () => {
    seed();
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineOnly));
    expect(fetchQuery).toHaveBeenCalledTimes(1);
  });
});

describe('useQueryStore offline-only local miss', () => {
  function localMiss() {
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineOnly));
    latest().next({
      data: new Uint8Array([]),
      status: QueryStatus.Success,
      successfulServers: 0,
      pendingServers: 0,
    });
  }

  it.each([FetchMode.OfflineFirst, FetchMode.Default])(
    'fetches and shows loading when a %s consumer joins',
    (fetchMode) => {
      localMiss();

      useQueryStore.getState().subscribe(KEY, args(fetchMode));
      expect(fetchQuery).toHaveBeenCalledTimes(2);
      expect(fetchQuery.mock.calls[1]?.[2]).toMatchObject({ fetchMode });
      expect(useQueryStore.getState().queries.get(KEY)?.status).toBe(
        QueryStatus.Loading,
      );
    },
  );

  it('does not restart a fetch already in flight', () => {
    localMiss();
    expect(fetchQuery).toHaveBeenCalledTimes(1);

    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineFirst));
    expect(fetchQuery).toHaveBeenCalledTimes(2);

    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineFirst));
    expect(fetchQuery).toHaveBeenCalledTimes(2);
  });

  it('settles offline-only consumers without fetching', () => {
    localMiss();
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineOnly));
    expect(fetchQuery).toHaveBeenCalledTimes(1);
    expect(useQueryStore.getState().queries.get(KEY)?.status).toBe(
      QueryStatus.Success,
    );
  });

  it('keeps a server-confirmed miss when the consumers remount', () => {
    // A feed row: the avatar reads offline-only, then the name reads
    // offline-first and the servers confirm there is no profile.
    localMiss();
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineFirst));
    latest().next({
      data: new Uint8Array([]),
      status: QueryStatus.Success,
      successfulServers: 1,
      pendingServers: 0,
    });
    latest().complete();
    expect(fetchQuery).toHaveBeenCalledTimes(2);

    // The row scrolls away and comes back.
    useQueryStore.getState().unsubscribe(KEY);
    useQueryStore.getState().unsubscribe(KEY);
    localMiss();
    expect(fetchQuery).toHaveBeenCalledTimes(3);

    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineFirst));
    expect(fetchQuery).toHaveBeenCalledTimes(3);
    expect(useQueryStore.getState().queries.get(KEY)?.status).toBe(
      QueryStatus.Success,
    );
  });
});

describe('useQueryStore offline-first and offline-only together', () => {
  function emit(data: Uint8Array, successfulServers: number) {
    latest().next({
      data,
      status: QueryStatus.Success,
      successfulServers,
      pendingServers: 0,
    });
  }

  it('reads stored data without fetching when offline-only goes first', () => {
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineOnly));
    emit(DATA, 0);

    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineFirst));
    expect(fetchQuery).toHaveBeenCalledTimes(1);
  });

  it('reads stored data without fetching when offline-first goes first', () => {
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineFirst));
    emit(DATA, 0);
    latest().complete();

    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineOnly));
    expect(fetchQuery).toHaveBeenCalledTimes(1);
  });

  it('lets offline-only consumers wait on an offline-first fetch', () => {
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineFirst));
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineOnly));
    expect(fetchQuery).toHaveBeenCalledTimes(1);

    emit(new Uint8Array([]), 1);
    const entry = useQueryStore.getState().queries.get(KEY);
    expect(entry?.status).toBe(QueryStatus.Success);
    expect(entry?.successfulServers).toBe(1);
  });

  it('keeps the server answer when offline-first remounts onto the core cache', () => {
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineFirst));
    emit(new Uint8Array([]), 1);
    latest().complete();
    useQueryStore.getState().unsubscribe(KEY);

    // rs-core answers from its own cache: no servers, nothing pending.
    useQueryStore.getState().subscribe(KEY, args(FetchMode.OfflineFirst));
    expect(useQueryStore.getState().queries.get(KEY)?.status).toBe(
      QueryStatus.Success,
    );
    emit(new Uint8Array([]), 0);
    latest().complete();

    const entry = useQueryStore.getState().queries.get(KEY);
    expect(entry?.status).toBe(QueryStatus.Success);
    expect(entry?.successfulServers).toBe(1);
  });
});
