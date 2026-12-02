import { useToast } from '@/src/common/components/toast';
import { confirm } from '@/src/common/lib/dialogs/alert';
import {
  DEFAULT_SEED_SERVERS,
  useCurrentIdentity,
  usePolycentricSnapshot,
} from '@/src/common/lib/polycentric-hooks';
import { invalidateAllQueries } from '@/src/common/query/hooks/useQuery';
import { ServerAlreadyAddedError } from '@polycentric/react-native-sdk';
import { useState } from 'react';

export function useServerSettings() {
  const { client, actor } = usePolycentricSnapshot();
  const { identity, identityKey } = useCurrentIdentity();
  const toast = useToast();

  // The server list we render needs to be reactive on the server list state,
  // so we read from useCurrentIdentity().
  // However, we perform our actions on snapshotted actor, so we need to ensure
  // they are not out of sync before we make changes.
  const requireActor = () => {
    if (!actor) throw new Error('No active identity');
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
      await requireActor().identityMutator.addServer(url);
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

  const removeServer = async (server: string) => {
    const ok = await confirm({
      title: 'Remove Server',
      message: `Remove ${server}?`,
      confirmText: 'Remove',
    });
    if (!ok) return;
    setIsBusy(true);
    try {
      await requireActor().identityMutator.removeServer(server);
      invalidateAllQueries(client);
      toast.success('Server removed');
    } catch (err) {
      console.error('Failed to remove server:', err);
      toast.error(
        err instanceof Error ? err.message : 'Could not remove server',
      );
    } finally {
      setIsBusy(false);
    }
  };

  return {
    servers,
    suggestedServers,
    isBusy,
    addError,
    addServer,
    removeServer,
  };
}
