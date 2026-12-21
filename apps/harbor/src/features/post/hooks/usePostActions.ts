import { COLLECTION, SyncStrategy, v2 } from '@polycentric/react-native-sdk';
import { router, useLocalSearchParams, useSegments } from 'expo-router';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import {
  getKeyFingerprint,
  hexToBytes,
  type PostData,
} from '@/src/common/lib/polycentric-hooks/helpers';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import {
  alterPostQuoteCount,
  alterPostReplyCount,
  feedQueryKeys,
  threadQueryKey,
} from '@/src/features/feed/hooks/feedCache';

type PostActions = {
  /**
   * Reports a post to the moderation system
   */
  reportAsync: () => Promise<void>;
  /**
   * Deletes a post.
   * Delete events act as tombstone of a referenced event.
   */
  deleteAsync: () => Promise<void>;
};

/**
 * Various actions relating to a post, such as deleting, editing,
 * reporting, etc.
 */
export default function usePostActions(post: PostData): PostActions {
  const { client, requireActor } = usePolycentric();
  const segments = useSegments();

  const { identityId, keyFingerprint, sequence } = useLocalSearchParams<{
    identityId?: string;
    keyFingerprint?: string;
    sequence?: string;
  }>();

  // Tombstone the event identified by `hexEventKey` (a FEED-collection
  // Delete referencing it).
  const deleteEventAtKey = async (hexEventKey: string) => {
    const actor = requireActor();
    const eventKey = v2.EventKey.fromBinary(hexToBytes(hexEventKey));
    const deleteContent = v2.Content.create({
      contentBody: {
        oneofKind: 'delete',
        delete: { eventKey },
      },
    });

    await actor.createEvent({
      collection: COLLECTION.FEED,
      content: deleteContent,
    });

    // TODO: do we care if push failed?
    await actor.sync(SyncStrategy.PARTIAL_PUSH);
  };

  const invalidateFeeds = (
    identity: string,
    replyParent?: string,
    quoted?: string,
  ) => {
    invalidateQuery(client, feedQueryKeys.following(identity));
    invalidateQuery(client, feedQueryKeys.identity(identity));
    invalidateQuery(client, feedQueryKeys.explore(identity));

    if (replyParent) {
      alterPostReplyCount(feedQueryKeys.following(identity), replyParent, -1);
      alterPostReplyCount(feedQueryKeys.recommended(identity), replyParent, -1);
      alterPostReplyCount(
        feedQueryKeys.identity(
          v2.EventKey.fromBinary(hexToBytes(replyParent)).identity,
        ),
        replyParent,
        -1,
      );
      alterPostReplyCount(feedQueryKeys.explore(identity), replyParent, -1);
    }

    if (quoted) {
      alterPostQuoteCount(feedQueryKeys.following(identity), quoted, -1);
      alterPostQuoteCount(feedQueryKeys.recommended(identity), quoted, -1);
      alterPostQuoteCount(
        feedQueryKeys.identity(
          v2.EventKey.fromBinary(hexToBytes(quoted)).identity,
        ),
        quoted,
        -1,
      );
      alterPostQuoteCount(feedQueryKeys.explore(identity), quoted, -1);
    }
  };

  const invalidateReplyThreads = (
    reply: PostData['reply'],
    deletion?: boolean,
  ) => {
    if (!reply) return;

    const parents = [reply.parentId, reply.rootId].filter(
      (id): id is string => !!id,
    );

    for (const parentId of new Set(parents)) {
      const key = threadQueryKey(parentId);

      invalidateQuery(client, key);

      if (reply.parentId && deletion) {
        alterPostReplyCount(key, reply.parentId, -1);
      }
    }
  };

  const invalidateQuoteThreads = (
    quoteId: PostData['quoteId'],
    deletion?: boolean,
  ) => {
    if (!quoteId) return;

    const key = threadQueryKey(quoteId);

    invalidateQuery(client, key);

    if (deletion) {
      alterPostQuoteCount(key, quoteId, -1);
    }
  };

  return {
    reportAsync: async () => {
      // TODO: discuss if we should record report events or
      // treat them as private interactions direct to server.
    },
    deleteAsync: async () => {
      await deleteEventAtKey(post.id);
      invalidateFeeds(post.identity, post.reply?.parentId, post.quoteId);
      invalidateReplyThreads(post.reply, true);
      invalidateQuoteThreads(post.quoteId, true);

      // We want to change the active page if we are currently viewing the post
      // that just got deleted:

      const onPostScreen =
        segments[0] === '[identityId]' && segments[1] === 'post';

      const isSubject =
        post.identity === identityId &&
        getKeyFingerprint(post.signedBy) === keyFingerprint &&
        post.sequence === sequence;

      if (onPostScreen && isSubject) {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('../../');
        }

        return;
      }
    },
  };
}
