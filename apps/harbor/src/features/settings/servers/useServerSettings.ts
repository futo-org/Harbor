import {
  RemoteIdentityDeletionError,
  ServerAlreadyAddedError,
} from '@polycentric/react-native-sdk';
import { useRef, useState } from 'react';
import { useToast } from '@/src/common/components/toast/useToast';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import {
  DEFAULT_SEED_SERVERS,
  useCurrentIdentity,
} from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { invalidateAllQueries } from '@/src/common/query/hooks/useQuery';

export type ServerRemoval = {
  server: string;
  /** The server did not confirm that it deleted the identity. */
  deletionFailed: boolean;
};

export function useServerSettings() {
  const { client, requireActor } = usePolycentric();
  const { identity, identityKey } = useCurrentIdentity();
  const toast = useToast();

  // The server list we render needs to be reactive on the server list state,
  // so we read from useCurrentIdentity().
  // However, we perform our actions on snapshotted actor, so we need to ensure
  // they are not out of sync before we make changes.
  const requireMatchingActor = () => {
    const actor = requireActor();
    if (actor.identity !== identityKey) {
      throw new Error('Active identity changed');
    }
    return actor;
  };

  // Servers come from the identity document; identities that have never
  // configured a list fall back to the client's default servers. An
  // explicitly empty list stays empty.
  const servers = identity?.servers ?? client.seedServers;
  const suggestedServers = DEFAULT_SEED_SERVERS.filter(
    (server) => !servers.includes(server),
  );

  const [isBusy, setIsBusy] = useState(false);
  const [addError, setAddError] = useState<Error | null>(null);

  const addServer = async (url: string) => {
    if (!url || isBusy) return false;
    setIsBusy(true);
    setAddError(null);
    try {
      await requireMatchingActor().identityMutator.addServer(url);
      invalidateAllQueries(client);
      toast.success('Server added');
      return true;
    } catch (err) {
      if (err instanceof ServerAlreadyAddedError) {
        toast.info('Server already added');
        return false;
      }
      console.error('Failed to add server:', err);
      toast.error('Could not add server');
      setAddError(err instanceof Error ? err : new Error(String(err)));
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  // The server being removed, from the confirmation until it is off the list.
  const [removal, setRemoval] = useState<ServerRemoval | null>(null);
  // True once a deletion request may have reached that server unanswered.
  const deletionMayHaveLanded = useRef(false);

  const runRemoval = async (skipRemoteDeletion: boolean) => {
    if (!removal || isBusy) return;

    const { server } = removal;

    setIsBusy(true);

    try {
      const { identityMutator } = requireMatchingActor();

      try {
        await identityMutator.removeServer(server, { skipRemoteDeletion });
      } catch (err) {
        if (!(err instanceof RemoteIdentityDeletionError)) throw err;

        // A server that no longer knows the identity after an unanswered
        // request has most likely deleted it then.
        if (!err.identityUnknown || !deletionMayHaveLanded.current) {
          console.error('Failed to delete identity from server:', err);
          deletionMayHaveLanded.current = !err.identityUnknown;
          setRemoval({ server, deletionFailed: true });
          return;
        }

        await identityMutator.removeServer(server, {
          skipRemoteDeletion: true,
        });
      }

      setRemoval(null);
      invalidateAllQueries(client);
      toast.success('Server removed');
    } catch (err) {
      console.error('Failed to remove server:', err);
      setRemoval(null);
      toast.error(
        err instanceof Error ? err.message : 'Could not remove server',
      );
    } finally {
      setIsBusy(false);
    }
  };

  /** Opens the removal confirmation for `server`. */
  const requestRemoval = (server: string) => {
    if (isBusy) return;

    deletionMayHaveLanded.current = false;
    setRemoval({ server, deletionFailed: false });
  };

  /** Deletes the identity from the server, then removes it from the list. */
  const confirmRemoval = () => runRemoval(false);

  /** Removes the server without deleting the identity from it. */
  const removeAnyway = () => runRemoval(true);

  const cancelRemoval = () => setRemoval(null);

  return {
    servers,
    suggestedServers,
    isBusy,
    addError,
    addServer,
    removal,
    requestRemoval,
    confirmRemoval,
    removeAnyway,
    cancelRemoval,
  };
}
