import {
  COLLECTION,
  type PolycentricActor,
  Query,
  QueryStatus,
  v2,
} from '@polycentric/react-native-sdk';
import { act, renderHook } from '@testing-library/react-native';
import {
  decodePostBundle,
  eventKeyId,
  type PostData,
} from '@/src/common/lib/polycentric-hooks/helpers';
import {
  isUnderQueryKey,
  type QueryRef,
} from '@/src/common/query/hooks/useQuery';
import { useComposer } from '@/src/features/composer/hooks/useComposer';
import { useComposerStore } from '@/src/features/composer/hooks/useComposerStore';
import useFollows from '@/src/features/follow/hooks/useFollows';
import useListNotifications from '@/src/features/notifications/hooks/useListNotifications';
import usePostActions from '@/src/features/post/hooks/usePostActions';
import useReposts from '@/src/features/post/hooks/useReposts';
import useReactions from '@/src/features/reaction/useReactions';
import { searchQueryKeys } from '@/src/features/search/hooks/useSearchPosts';
import { feedQueryKeys, threadQueryKey, useFeedDataStore } from './feedCache';

jest.mock('@polycentric/react-native-sdk', () => ({
  v2: jest.requireActual('../../../../../../packages/js/js-sdk/src/proto/v2'),
  COLLECTION: { FEED: 1, INTERACTIONS: 2, GRAPH: 3 },
  QueryStatus: { Loading: 'loading', Success: 'success' },
  SearchPostsSort: { Default: 0, Top: 1, Latest: 2 },
  SyncStrategy: { PARTIAL_PUSH: 'partial' },
  FetchMode: { OfflineOnly: 'offline' },
  Query: { GetEvent: class {}, ListNotifications: class {} },
  labelsFromNotificationsResponse: () => [],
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
jest.mock('@/src/common/settings/useOmitLabels', () => ({
  useOmitLabels: () => [],
}));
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
const notificationPostKey = v2.EventKey.create({ ...postKey, sequence: 2n });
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
// The composer looks up a quoted event to learn its type, so `GetEvent`
// answers with `post` as a stored event.
const postBundle = v2.EventBundle.create({
  signedEvent: v2.SignedEvent.create({
    eventBytes: v2.Event.toBinary(v2.Event.create({ key: postKey })),
  }),
  serializedContent: {
    contentBytes: v2.Content.toBinary(
      v2.Content.create({
        contentBody: { oneofKind: 'post', post: v2.Post.create() },
      }),
    ),
  },
});
const fetchQuery = jest.fn((_key: unknown, query: unknown) => ({
  subscribe({
    next,
    complete,
  }: {
    next: (result: Partial<QueryRef>) => void;
    complete: () => void;
  }) {
    if (query instanceof Query.GetEvent) {
      next({
        data: v2.EventBundle.toBinary(postBundle).slice().buffer,
        status: QueryStatus.Success,
        successfulServers: 0,
        pendingServers: 0,
      });
    }
    complete();

    return { unsubscribe: jest.fn() };
  },
}));
const postsAtSync: Record<string, PostData>[] = [];
const sync = jest.fn(async () => {
  postsAtSync.push(readCachedPosts());
});
const mockActor = {
  identity: 'me',
  client: {
    core: { invalidateQuery, fetchQuery },
    resolveServersFor: () => [],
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
  sync,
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
  quotes: feedQueryKeys.postQuotes('quoted-post'),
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

it("increments only the target post from each feed's starting count", async () => {
  const key = feedQueryKeys.following('me', 'top').join('\0');
  const data = new ArrayBuffer(1);
  const store = useFeedDataStore.getState();
  const readTopPosts = () =>
    store.getFeedEntry(key, data, () => [
      [
        { ...post, repostCount: 4 },
        { ...post, id: 'other', repostCount: 2 },
      ],
      undefined,
    ])?.output;

  readTopPosts();
  store.pullCachedFeed(key, data);
  await useReposts.getState().addRepost(mockActor, post);

  expect(postsAtSync[0].following.repostCount).toBe(1);
  expect(readTopPosts()).toMatchObject([
    { id: post.id, repostCount: 5 },
    { id: 'other', repostCount: 2 },
  ]);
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

describe.each([
  ['reply', v2.NotificationKind.REPLY],
  ['quote', v2.NotificationKind.QUOTE],
  ['mention', v2.NotificationKind.MENTION],
] as const)('%s notification', (_, kind) => {
  it('adds a reaction to the counts returned by the server', async () => {
    const getPost = await renderNotification(kind, {
      upvoteCount: 10,
      reactionCount: 10,
      emojiReactions: [laughs],
    });
    const added = await readBeforeSync(getPost, () =>
      useReactions.getState().toggleReaction(mockActor, getPost(), '😂'),
    );

    expect(added).toMatchObject({
      upvoteCount: 11,
      totalReactionCount: 11,
      reactionTallies: [{ ...laughs, count: 11 }],
    });
  });

  it('shows a local reaction, emoji change and removal without server counts', async () => {
    const getPost = await renderNotification(kind);
    const { toggleReaction } = useReactions.getState();
    const toggle = (emoji: string) =>
      readBeforeSync(getPost, () =>
        toggleReaction(mockActor, getPost(), emoji),
      );

    const added = await toggle('😂');
    const changed = await toggle('❤️');
    const removed = await toggle('❤️');

    expect(added).toMatchObject({
      upvoteCount: 1,
      totalReactionCount: 1,
      reactionTallies: [{ emoji: '😂', positive: true, count: 1 }],
    });
    expect(changed).toMatchObject({
      upvoteCount: 1,
      totalReactionCount: 1,
      reactionTallies: [{ emoji: '❤️', positive: true, count: 1 }],
    });
    expect(removed.upvoteCount ?? 0).toBe(0);
    expect(removed.totalReactionCount ?? 0).toBe(0);
    expect(removed.reactionTallies ?? []).toEqual([]);
  });

  it('shows a repost and undo before sync completes', async () => {
    const getPost = await renderNotification(kind);
    const { addRepost, removeRepost } = useReposts.getState();
    const added = await readBeforeSync(getPost, () =>
      addRepost(mockActor, getPost()),
    );
    const removed = await readBeforeSync(getPost, () =>
      removeRepost(mockActor, getPost().id),
    );

    expect([added.repostCount, removed.repostCount ?? 0]).toEqual([1, 0]);
  });

  it.each(['replyCount', 'quoteCount'] as const)(
    'updates %s on publish and delete',
    async (counter) => {
      const getPost = await renderNotification(kind);
      const pending = Promise.withResolvers<void>();

      sync.mockReturnValueOnce(pending.promise);

      const deletePost = await publishPost(
        counter === 'replyCount'
          ? { replyTo: getPost() }
          : { quote: notificationPostKey },
      );
      const added = getPost()[counter];

      await act(async () => {
        pending.resolve();
        await deletePost();
      });
      expect([added, getPost()[counter] ?? 0]).toEqual([1, 0]);
    },
  );
});

describe('refreshes Following and preserves For You', () => {
  it('after publishing and deleting a post', async () => {
    const deletePost = await publishPost({});

    expectHomeFeedInvalidations();

    await deletePost();
    expectHomeFeedInvalidations();
  });

  it('after reposting and undoing a repost', async () => {
    const { addRepost, removeRepost } = useReposts.getState();

    await addRepost(mockActor, post);
    expectHomeFeedInvalidations();

    await removeRepost(mockActor, post.id);
    expectHomeFeedInvalidations();
  });

  it('after following and unfollowing', async () => {
    const { addFollow, removeFollow } = useFollows.getState();

    await addFollow(mockActor, post.identity);
    expectHomeFeedInvalidations();

    await removeFollow(mockActor, post.identity);
    expectHomeFeedInvalidations();
  });

  function expectHomeFeedInvalidations() {
    expect(isFeedInvalidated(homeFeeds.following)).toBe(true);
    expect(isFeedInvalidated(homeFeeds.recommended)).toBe(false);
    invalidateQuery.mockClear();
  }

  function isFeedInvalidated(key: string[]) {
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

async function renderNotification(
  kind: v2.NotificationKind,
  meta?: v2.EventMetadata,
) {
  const content = v2.Content.create({
    contentBody: { oneofKind: 'post', post: v2.Post.create({ text: 'hello' }) },
  });
  const triggerEvent = v2.EventBundle.create({
    meta,
    signedEvent: {
      eventBytes: v2.Event.toBinary(
        v2.Event.create({ key: notificationPostKey }),
      ),
    },
    serializedContent: { contentBytes: v2.Content.toBinary(content) },
  });
  const response = v2.ListNotificationsResponse.create({
    notifications: [{ kind, triggerEvent }],
  });

  fetchQuery.mockReturnValueOnce({
    subscribe({
      next,
      complete,
    }: {
      next: (result: Partial<QueryRef>) => void;
      complete: () => void;
    }) {
      next({
        data: v2.ListNotificationsResponse.toBinary(response).slice().buffer,
        status: QueryStatus.Success,
        successfulServers: 1,
        pendingServers: 0,
      });
      complete();

      return { unsubscribe: jest.fn() };
    },
  });

  const { result } = await renderHook(() => useListNotifications());

  return () => {
    const item = result.current.items[0];
    if (item.kind === 'reply') return item.reply;

    if (item.kind === 'quote') return item.quote;

    if (item.kind === 'mention') return item.mentioningPost;

    throw new Error('Expected a post notification');
  };
}

async function readBeforeSync(
  getPost: () => PostData,
  action: () => Promise<void>,
) {
  const pending = Promise.withResolvers<void>();

  sync.mockReturnValueOnce(pending.promise);

  let completed: Promise<void>;

  await act(async () => {
    completed = action();
  });

  const current = getPost();

  await act(async () => {
    pending.resolve();
    await completed;
  });

  return current;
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
