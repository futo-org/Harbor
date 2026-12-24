import {
  COLLECTION,
  type PolycentricActor,
  type PolycentricClient,
  v2,
} from '@polycentric/react-native-sdk';
import { create } from 'zustand';
import {
  type DecodedBundle,
  decodeBundle,
} from '@/src/common/lib/polycentric-hooks/helpers';
import { invalidateAllQueries } from '@/src/common/query/hooks/useQuery';

type BlocksState = {
  blocks: Map<string, boolean>;

  isBlocked: (identity: string) => boolean;
  addBlock: (actor: PolycentricActor, identity: string) => Promise<void>;
  removeBlock: (actor: PolycentricActor, identity: string) => Promise<void>;
  refresh: (client: PolycentricClient) => Promise<void>;
};

function hasSameIdentities(
  a: Map<string, boolean>,
  b: Map<string, boolean>,
): boolean {
  if (a.size !== b.size) return false;
  for (const identity of a.keys()) {
    if (!b.has(identity)) return false;
  }
  return true;
}

/**
 * Blocked identities of the active user. Even though blocked content is removed
 * from query results by `polycentric-core`, block state should be provided to
 * react native components related to managing that block state.
 */
const useBlocks = create<BlocksState>((set, get) => {
  const setBlocks = (blocks: Map<string, boolean>) => set({ blocks });

  return {
    blocks: new Map(),

    isBlocked(identity) {
      return !!get().blocks.get(identity);
    },

    async addBlock(actor, identity) {
      const blocks = get().blocks;

      const content = v2.Content.create({
        contentBody: {
          oneofKind: 'block',
          block: { identity },
        },
      });

      try {
        await actor.createEvent({ collection: COLLECTION.GRAPH, content });
      } catch (err) {
        console.error(err);
        return;
      }

      setBlocks(new Map(blocks).set(identity, true));

      // Blocked content is filtered on the device, so their posts leave the
      // feeds now, without waiting on the servers.
      invalidateAllQueries(actor.client);

      // A failed push does not reject; the next sync pushes the event again.
      await actor.sync().catch((err) => console.error(err));
    },

    async removeBlock(actor, identity) {
      const blocks = get().blocks;

      const self = actor.identity;
      const bundles = actor.client.listValidEvents(self, COLLECTION.GRAPH);

      const targets = bundles
        .map((bundle) => decodeBundle(bundle, 'block'))
        .filter(
          (entry): entry is DecodedBundle<'block'> =>
            entry !== null && entry.content.identity === identity,
        );

      const next = new Map(blocks);
      next.delete(identity);
      setBlocks(next);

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
            collection: COLLECTION.GRAPH,
            content: deleteContent,
          });
        }
      } catch (err) {
        console.error(err);
        setBlocks(blocks);
        return;
      }

      if (targets.length > 0) {
        await actor.sync().catch((err) => console.error(err));
        invalidateAllQueries(actor.client);
      }
    },

    async refresh(client) {
      const actor = client.currentActor;
      if (!actor) return;

      const blocks = new Map<string, boolean>(
        actor.blockedIdentities().map((identity) => [identity, true]),
      );

      if (!hasSameIdentities(blocks, get().blocks)) setBlocks(blocks);
    },
  };
});
export default useBlocks;
