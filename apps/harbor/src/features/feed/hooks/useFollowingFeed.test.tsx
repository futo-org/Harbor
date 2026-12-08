import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { feedQueryKeys } from './feedCache';

// The following feed is per-identity, and a query only re-subscribes when its
// key or `enabled` changes. Two ways this went wrong on /feed: a fan-out
// attached with no follower and never retried, and the follower was read from
// `client.activeIdentityKey`, which no render subscribes to and which stays
// null for an identity whose active-key mapping was never stored. Either way
// no GetFollowingFeed request was made.

/** The non-reactive field on the rs-core client. */
let mockActiveIdentityKey = '';
/** What the provider resolved, held as React state. */
let mockResolvedIdentity = '';

type CapturedCall = {
  queryKey: string[];
  enabled: boolean;
  query: Record<string, unknown>;
};
let mockCaptured: CapturedCall[] = [];

jest.mock('@/src/common/query/hooks/useQuery', () => ({
  useQuery: (
    queryKey: string[],
    factory: (s: unknown, d: unknown) => Record<string, unknown>,
    _opts: unknown,
    enabled: boolean,
  ) => {
    mockCaptured.push({
      queryKey,
      enabled,
      query: factory(undefined, undefined),
    });
    return {
      data: null,
      status: 'loading',
      hasPendingRefresh: false,
      error: null,
      refresh: jest.fn(),
      extend: jest.fn(),
    };
  },
  RefreshStrategy: { Lazy: 'lazy' },
}));

jest.mock('@polycentric/react-native-sdk', () => {
  const actual = jest.requireActual(
    '../../../../../../packages/js/js-sdk/src/proto/v2',
  );
  return {
    v2: actual,
    Query: {
      GetFollowingFeed: class GetFollowingFeed {
        constructor(args: Record<string, unknown>) {
          Object.assign(this, args);
        }
      },
    },
    QueryStatus: { Loading: 'loading' },
    UpdateMode: { Merge: 'merge' },
    FeedSort: { Default: 'default', Top: 'top', Latest: 'latest' },
  };
});

jest.mock('@/src/common/lib/polycentric-hooks/helpers', () => ({
  ...jest.requireActual('@/src/common/lib/polycentric-hooks/helpers'),
  shouldExtend: () => false,
  extractFeedToken: () => undefined,
  decodePostBundle: jest.fn(),
}));
jest.mock('@/src/common/lib/polycentric-hooks/context', () => ({
  usePolycentricContext: () => ({
    client: { activeIdentityKey: mockActiveIdentityKey },
  }),
}));
jest.mock('@/src/common/lib/polycentric-hooks/PolycentricProvider', () => ({
  useCurrentIdentity: () => ({
    identityKey: mockResolvedIdentity || null,
    hasIdentity: !!mockResolvedIdentity,
  }),
}));

jest.mock('@/src/common/settings/useOmitLabels', () => ({
  useOmitLabels: () => [],
}));

function renderFollowingFeed() {
  // Imported lazily so the mocks above are in place.
  const { useFollowingFeed } = jest.requireActual('./useFollowingFeed');
  function Probe() {
    useFollowingFeed({ enabled: true });
    return null;
  }
  act(() => {
    TestRenderer.create(<Probe />);
  });
  return mockCaptured[mockCaptured.length - 1];
}

beforeEach(() => {
  mockCaptured = [];
  mockActiveIdentityKey = '';
  mockResolvedIdentity = '';
});

describe('feedQueryKeys.following', () => {
  it('partitions by identity and sort', () => {
    expect(feedQueryKeys.following('id-a', 'latest')).toEqual([
      'feed',
      'following',
      'id-a',
      'latest',
    ]);
  });

  it('is a prefix without `sort`, so cache invalidation matches every sort', () => {
    expect(feedQueryKeys.following('id-a')).toEqual([
      'feed',
      'following',
      'id-a',
    ]);
    const prefix = feedQueryKeys.following('id-a').join('\0');
    expect(
      feedQueryKeys.following('id-a', 'top').join('\0').startsWith(prefix),
    ).toBe(true);
  });
});

describe('useFollowingFeed', () => {
  it('holds the query until the identity is known', () => {
    expect(renderFollowingFeed().enabled).toBe(false);
  });

  it('queries once the identity is known', () => {
    mockResolvedIdentity = 'id-a';

    const call = renderFollowingFeed();
    expect(call.enabled).toBe(true);
    expect(call.query.followerIdentity).toBe('id-a');
    expect(call.queryKey).toEqual(['feed', 'following', 'id-a', 'latest']);
  });

  it('queries even when the client field was never populated', () => {
    // What broke on staging: a valid resolved identity, but no stored
    // active-key mapping, so `client.activeIdentityKey` stays null forever.
    mockActiveIdentityKey = '';
    mockResolvedIdentity = 'id-a';

    const call = renderFollowingFeed();
    expect(call.enabled).toBe(true);
    expect(call.query.followerIdentity).toBe('id-a');
  });

  it('ignores a stale client field', () => {
    mockActiveIdentityKey = 'id-stale';
    mockResolvedIdentity = 'id-current';

    expect(renderFollowingFeed().query.followerIdentity).toBe('id-current');
  });

  it('changes the query key when the identity arrives, so the query re-subscribes', () => {
    const withoutIdentity = renderFollowingFeed().queryKey.join('\0');
    mockResolvedIdentity = 'id-a';
    const withIdentity = renderFollowingFeed().queryKey.join('\0');
    expect(withIdentity).not.toBe(withoutIdentity);
  });
});
