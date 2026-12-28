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
  alterPostCount,
  feedQueryKeys,
  invalidatePostFeeds,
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

  return {
    reportAsync: async () => {
      // TODO: discuss if we should record report events or
      // treat them as private interactions direct to server.
    },
    deleteAsync: async () => {
      await deleteEventAtKey(post.id);

      const parentId = post.reply?.parentId;

      if (parentId) alterPostCount(parentId, 'replyCount', -1);

      if (post.quoteId) alterPostCount(post.quoteId, 'quoteCount', -1);

      invalidatePostFeeds(client, post.identity);

      if (post.quoteId) {
        invalidateQuery(client, feedQueryKeys.postQuotes(post.quoteId));
      }

      for (const id of new Set([parentId, post.reply?.rootId, post.quoteId])) {
        if (id) invalidateQuery(client, threadQueryKey(id));
      }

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
