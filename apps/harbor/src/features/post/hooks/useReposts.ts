import {
  COLLECTION,
  type PolycentricActor,
  type PolycentricClient,
  v2,
} from '@polycentric/react-native-sdk';
import { create } from 'zustand';
import {
  eventKeyId,
  hexToBytes,
  type PostData,
} from '@/src/common/lib/polycentric-hooks/helpers';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import {
  alterPostRepostCount,
  feedQueryKeys,
  threadQueryKey,
} from '../../feed/hooks/feedCache';

type RepostsState = {
  reposts: Map<string, string>;
  hasReposted: (targetId: string) => boolean;
  addRepost: (actor: PolycentricActor, post: PostData) => Promise<void>;
  removeRepost: (actor: PolycentricActor, targetId: string) => Promise<void>;
  refresh: (client: PolycentricClient) => Promise<void>;
};

/**
 * Decode `Repost` target/repost ids out of an EventBundle. Returns `null` if the
 * bundle doesn't carry a Repost.
 */
function decodeRepost(
  bundle: v2.EventBundle,
): { event: v2.Event; targetIdHex: string; repostIdHex: string } | null {
  if (!bundle.signedEvent || !bundle.serializedContent?.contentBytes) {
    return null;
  }

  let content: v2.Content;

  try {
    content = v2.Content.fromBinary(bundle.serializedContent.contentBytes);
  } catch {
    return null;
  }

  if (content.contentBody.oneofKind !== 'repost') return null;

  const target = content.contentBody.repost.post;
  if (!target) return null;

  const event = v2.Event.fromBinary(bundle.signedEvent.eventBytes);
  if (!event.key) return null;

  return {
    event,
    targetIdHex: eventKeyId(target),
    repostIdHex: eventKeyId(event.key),
  };
}

function invalidateFeeds(client: PolycentricClient, identity: string) {
  invalidateQuery(client, feedQueryKeys.following(identity));
  invalidateQuery(client, feedQueryKeys.identity(identity));
  invalidateQuery(client, feedQueryKeys.explore(identity));
}

const useReposts = create<RepostsState>((set, get) => ({
  reposts: new Map(),
  hasReposted(targetId) {
    return get().reposts.has(targetId);
  },
  /**
   * Create the Repost event for `post.id`, optimistically record the mapping,
   * then sync. Reverts the mapping on error.
   */
  async addRepost(actor, post) {
    const reposts = get().reposts;
    if (reposts.has(post.id)) return;

    const targetKey = v2.EventKey.fromBinary(hexToBytes(post.id));
    const repostContent = v2.Content.create({
      contentBody: {
        oneofKind: 'repost',
        repost: { post: targetKey },
      },
    });

    const { eventKey } = await actor.createEvent({
      collection: COLLECTION.FEED,
      content: repostContent,
    });

    const repostIdHex = eventKeyId(eventKey);

    set({ reposts: new Map(reposts).set(post.id, repostIdHex) });

    const self = actor.identity;

    alterPostRepostCount(threadQueryKey(post.id), post.id, 1);
    alterPostRepostCount(feedQueryKeys.following(self), post.id, 1);
    alterPostRepostCount(feedQueryKeys.recommended(self), post.id, 1);
    alterPostRepostCount(feedQueryKeys.identity(post.identity), post.id, 1);
    alterPostRepostCount(feedQueryKeys.explore(self), post.id, 1);

    try {
      await actor.sync();
      invalidateFeeds(actor.client, actor.identity);
    } catch (err) {
      console.error(err);
    }
  },
  /**
   * Tombstone the repost event for `targetId`, optimistically removing the
   * mapping. Reverts on error.
   */
  async removeRepost(actor, targetId) {
    const self = actor.identity;

    const reposts = get().reposts;
    const bundles = actor.client.listValidEvents(self, COLLECTION.FEED);

    // Tombstone every Repost for `targetId` (a single identity may have
    // multiple events across signing keys)
    const targets = bundles.map(decodeRepost).filter(
      (
        entry,
      ): entry is {
        event: v2.Event;
        targetIdHex: string;
        repostIdHex: string;
      } => entry !== null && entry.targetIdHex === targetId,
    );

    const next = new Map(reposts);

    next.delete(targetId);
    set({ reposts: next });

    // The server counts every repost event, so drop one per tombstoned event
    const repostCountChange = -targets.length;

    alterPostRepostCount(threadQueryKey(targetId), targetId, repostCountChange);
    alterPostRepostCount(
      feedQueryKeys.following(self),
      targetId,
      repostCountChange,
    );
    alterPostRepostCount(
      feedQueryKeys.recommended(self),
      targetId,
      repostCountChange,
    );
    alterPostRepostCount(
      feedQueryKeys.identity(
        v2.EventKey.fromBinary(hexToBytes(targetId)).identity,
      ),
      targetId,
      repostCountChange,
    );
    alterPostRepostCount(
      feedQueryKeys.explore(self),
      targetId,
      repostCountChange,
    );

    try {
      for (const { event } of targets) {
        if (!event.key) continue;

        const deleteContent = v2.Content.create({
          contentBody: {
            oneofKind: 'delete',
            delete: { eventKey: event.key },
          },
        });

        await actor.createEvent({
          collection: COLLECTION.FEED,
          content: deleteContent,
        });
      }
    } catch (err) {
      console.error(err);
      set({ reposts });
    }

    if (targets.length > 0) {
      await actor.sync();
      invalidateFeeds(actor.client, self);
    }
  },
  /**
   * Read live repost events from the local outbox and rebuild the map.
   */
  async refresh(client) {
    const identity = client.currentActor?.identity;
    if (!identity) return;

    const bundles = client.listValidEvents(identity, COLLECTION.FEED);
    const reposts = new Map<string, string>();

    for (const bundle of bundles) {
      const decoded = decodeRepost(bundle);
      if (decoded) reposts.set(decoded.targetIdHex, decoded.repostIdHex);
    }

    set({ reposts });
  },
}));

export default useReposts;
