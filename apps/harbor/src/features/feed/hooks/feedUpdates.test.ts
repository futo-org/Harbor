import {
  COLLECTION,
  type PolycentricActor,
  v2,
} from '@polycentric/react-native-sdk';
import { act, renderHook } from '@testing-library/react-native';
import {
  decodePostBundle,
  eventKeyId,
  type PostData,
} from '@/src/common/lib/polycentric-hooks/helpers';
import { isUnderQueryKey } from '@/src/common/query/hooks/useQuery';
import { useComposer } from '@/src/features/composer/hooks/useComposer';
import { useComposerStore } from '@/src/features/composer/hooks/useComposerStore';
import useFollows from '@/src/features/follow/hooks/useFollows';
import usePostActions from '@/src/features/post/hooks/usePostActions';
import useReposts from '@/src/features/post/hooks/useReposts';
import useReactions from '@/src/features/reaction/useReactions';
import { searchQueryKeys } from '@/src/features/search/hooks/useSearchPosts';
import { feedQueryKeys, threadQueryKey, useFeedDataStore } from './feedCache';

jest.mock('@polycentric/react-native-sdk', () => ({
  v2: jest.requireActual('../../../../../../packages/js/js-sdk/src/proto/v2'),
  COLLECTION: { FEED: 1, INTERACTIONS: 2, GRAPH: 3 },
  QueryStatus: { Loading: 'loading' },
  SearchPostsSort: { Default: 0, Top: 1, Latest: 2 },
  SyncStrategy: { PARTIAL_PUSH: 'partial' },
  FetchMode: { OfflineOnly: 'offline' },
  Query: { GetEvent: class {} },
}));

jest.mock('expo-router', () => ({
  usePreventRemove: jest.fn(),
  useSegments: () => [],
  useLocalSearchParams: () => ({}),
}));
jest.mock('@/src/common/lib/polycentric-hooks/context', () => ({
  usePolycentric: () => ({
    actor: mockActor,
    requireActor: () => mockActor,
    client: mockActor.client,
  }),
}));
jest.mock('@/src/common/lib/polycentric-hooks/PolycentricProvider', () => ({
  useUsername: () => 'Author',
}));
jest.mock('@/src/common/lib/images/useImageAttachments', () => ({
  useImageAttachments: () => ({ resolveMedia: async () => [] }),
}));
jest.mock('@/src/common/link-previews/provider', () => ({
  useLinkPreviews: () => ({ enabled: false }),
}));
jest.mock('@/src/common/settings/useOmitLabels', () => ({}));
jest.mock('@/src/common/components/toast/useToast', () => ({
  toast: { success: jest.fn() },
}));

const signedBy = v2.PublicKey.create({ key: new Uint8Array([1]) });
const postKey = v2.EventKey.create({
  collection: COLLECTION.FEED,
  identity: 'author',
  signedBy,
  sequence: 1n,
});
const laughs = { emoji: '😂', positive: true, count: 10 };
const post: PostData = {
  id: eventKeyId(postKey),
  identity: postKey.identity,
  signedBy,
  sequence: '1',
  content: 'hello',
  createdAt: 1,
  images: [],
  links: [],
  signedEvent: v2.SignedEvent.create(),
  upvoteCount: 10,
  totalReactionCount: 10,
  reactionTallies: [laughs],
  replyCount: 0,
  quoteCount: 0,
  repostCount: 0,
};

const localEvents: v2.EventBundle[] = [];
const invalidateQuery = jest.fn<void, [string[]]>();
const postsAtSync: Record<string, PostData>[] = [];
const mockActor = {
  identity: 'me',
  client: {
    core: {
      invalidateQuery,
      fetchQuery: () => ({
        subscribe: ({ complete }: { complete: () => void }) => complete(),
      }),
    },
    contentManager: {
      build: (contentBody: v2.Content['contentBody']) =>
        v2.Content.create({ contentBody }),
    },
    listValidEvents: () => localEvents,
  },
  async createEvent({
    collection,
    content,
  }: {
    collection: number;
    content: v2.Content;
  }) {
    const eventKey = v2.EventKey.create({
      collection,
      identity: 'me',
      signedBy: { key: new Uint8Array([2]) },
      sequence: BigInt(localEvents.length + 1),
    });
    const signedEvent = v2.SignedEvent.create({
      eventBytes: v2.Event.toBinary(v2.Event.create({ key: eventKey })),
    });
    const contentBytes = v2.Content.toBinary(content);

    localEvents.push(
      v2.EventBundle.create({
        signedEvent,
        serializedContent: { contentBytes },
      }),
    );

    return { eventKey, signedEvent, contentBytes };
  },
  async sync() {
    postsAtSync.push(readCachedPosts());
    invalidateQuery.mockClear();
  },
} as unknown as PolycentricActor;

const homeFeeds = {
  following: feedQueryKeys.following('me', 'latest'),
  recommended: feedQueryKeys.recommended('me'),
};
const feeds = Object.entries({
  ...homeFeeds,
  explore: feedQueryKeys.explore('me', 'top'),
  author: feedQueryKeys.identity(post.identity),
  anywhere: feedQueryKeys.attribution('https://example.com'),
  search: searchQueryKeys.posts('latest', 'hello'),
  thread: threadQueryKey(post.id),
  childThread: threadQueryKey('child'),
  reposter: feedQueryKeys.identity('reposter'),
}).map(([name, key]) => ({
  name,
  key: key.join('\0'),
  data: new ArrayBuffer(1),
  item:
    name === 'reposter'
      ? { ...post, repostId: 'repost', repostedBy: 'reposter' }
      : post,
}));

beforeEach(() => {
  localEvents.length = 0;
  postsAtSync.length = 0;
  invalidateQuery.mockClear();
  useFeedDataStore.setState({ feedData: new Map() });
  useReactions.setState({ reactions: new Map() });
  useReposts.setState({ reposts: new Map() });
  useFollows.setState({ follows: new Map() });
  readCachedPosts();
});

describe.each(feeds)('$name', ({ name }) => {
  it('decrements a previously synced reaction when toggled off', async () => {
    const eventId = eventKeyId(
      v2.EventKey.create({
        identity: 'me',
        collection: COLLECTION.INTERACTIONS,
        sequence: 1n,
      }),
    );
    const activeReaction = {
      targetId: post.id,
      eventId,
      emoji: '😂',
      positive: true,
    };

    useReactions.setState({ reactions: new Map([[post.id, activeReaction]]) });

    await useReactions.getState().toggleReaction(mockActor, post, '😂');

    expect(postsAtSync[0][name]).toMatchObject({
      upvoteCount: 9,
      totalReactionCount: 9,
      reactionTallies: [{ ...laughs, count: 9 }],
    });
  });

  it('updates the count and emoji breakdown before syncing an add, swap or removal', async () => {
    const { toggleReaction } = useReactions.getState();

    await toggleReaction(mockActor, post, '😂');
    await toggleReaction(mockActor, post, '❤️');
    await toggleReaction(mockActor, post, '❤️');

    expect(postsAtSync.map((posts) => posts[name])).toMatchObject([
      {
        upvoteCount: 11,
        totalReactionCount: 11,
        reactionTallies: [{ ...laughs, count: 11 }],
      },
      {
        upvoteCount: 11,
        totalReactionCount: 11,
        reactionTallies: [laughs, { emoji: '❤️', positive: true, count: 1 }],
      },
      { upvoteCount: 10, totalReactionCount: 10, reactionTallies: [laughs] },
    ]);
  });

  it('updates the count before syncing a repost and undo', async () => {
    const { addRepost, removeRepost } = useReposts.getState();

    await addRepost(mockActor, post);
    await removeRepost(mockActor, post.id);

    expect(postsAtSync.map((posts) => posts[name].repostCount)).toEqual([1, 0]);
  });

  it.each(['replyCount', 'quoteCount'] as const)(
    'updates %s on publish and delete',
    async (counter) => {
      const deletePost = await publishPost(
        counter === 'replyCount' ? { replyTo: post } : { quote: postKey },
      );

      await deletePost();

      expect([
        postsAtSync[0][name][counter],
        readCachedPosts()[name][counter],
      ]).toEqual([1, 0]);
    },
  );
});

describe.each(Object.entries(homeFeeds))('%s refresh', (_, key) => {
  it('refreshes after publishing and deleting a post', async () => {
    const deletePost = await publishPost({});
    const afterPublish = isFeedInvalidated();

    await deletePost();
    expect([afterPublish, isFeedInvalidated()]).toEqual([true, true]);
  });

  it('refreshes after reposting and undoing a repost', async () => {
    const { addRepost, removeRepost } = useReposts.getState();

    await addRepost(mockActor, post);

    const afterRepost = isFeedInvalidated();

    await removeRepost(mockActor, post.id);
    expect([afterRepost, isFeedInvalidated()]).toEqual([true, true]);
  });

  it('refreshes after following and unfollowing', async () => {
    const { addFollow, removeFollow } = useFollows.getState();

    await addFollow(mockActor, post.identity);

    const afterFollow = isFeedInvalidated();

    await removeFollow(mockActor, post.identity);
    expect([afterFollow, isFeedInvalidated()]).toEqual([true, true]);
  });

  function isFeedInvalidated() {
    return invalidateQuery.mock.calls.some(([prefix]) =>
      isUnderQueryKey(key.join('\0'), prefix.join('\0')),
    );
  }
});

function readCachedPosts(): Record<string, PostData> {
  const store = useFeedDataStore.getState();
  const posts: Record<string, PostData> = {};

  for (const { name, key, data, item } of feeds) {
    const entry = store.getFeedEntry(key, data, () => [
      [{ ...item }],
      undefined,
    ]);

    store.pullCachedFeed(key, data);

    const target = entry?.output?.find((p) => p.id === post.id);
    if (!target) throw new Error(`Missing post in ${name}`);

    posts[name] = target;
  }

  return posts;
}

async function publishPost(target: {
  replyTo?: PostData;
  quote?: v2.EventKey;
}) {
  useComposerStore.getState().setText('new post');

  const { result } = await renderHook(() =>
    useComposer({ ...target, onPostCreated: jest.fn(), onClose: jest.fn() }),
  );

  await act(() => result.current.handlePost());
  expect(result.current.error).toBeNull();

  const published = decodePostBundle(localEvents[0]);
  if (!published) throw new Error('Missing published post');

  const actions = await renderHook(() => usePostActions(published));

  return actions.result.current.deleteAsync;
}
