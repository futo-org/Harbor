import {
  createPolycentricClient,
  FetchMode,
  type IdentityState,
  type PolycentricClient,
  type ServerPushResult,
  v2,
} from '@polycentric/react-native-sdk';
import * as SplashScreen from 'expo-splash-screen';
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform, Text, View } from 'react-native';
import { DEFAULT_IDENTITY_NAME } from '@/src/common/constants/constants';
import { HARBOR_APPLICATION } from '@/src/common/util/application';
import { publicEnv } from '@/src/common/util/env';
import useBlocks from '@/src/features/block/hooks/useBlocks';
import useCalendarStore from '@/src/features/calendar-events/hooks/useCalendarStore';
import { showPushIssueToasts } from '@/src/features/core/event-push-issues/pushIssueToasts';
import { useEventPushIssuesStore } from '@/src/features/core/event-push-issues/useEventPushIssuesStore';
import { useServerFailuresStore } from '@/src/features/core/server-failures/useServerFailuresStore';
import { useLastSyncStore } from '@/src/features/core/sync-status/useLastSyncStore';
import useFollows from '@/src/features/follow/hooks/useFollows';
import useReposts from '@/src/features/post/hooks/useReposts';
import { useProfile } from '@/src/features/profile/hooks/useProfile';
import useReactions from '@/src/features/reaction/useReactions';
import { useTheme } from '../../theme/provider';
import { Atoms } from '../../theme/tokens';
import { registerForPushNotifications } from '../notifications/registerPushToken';
import { useNotificationNavigation } from '../notifications/useNotificationNavigation';
import {
  PolycentricContext,
  type PolycentricContextValue,
  usePolycentric,
  usePolycentricContext,
} from './context';

// Defaults for local development
const DEFAULT_HOST = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';

/**
 * Comma-separated list of gRPC-web server URLs the client seeds
 * `client.seedServers` with. Read from `EXPO_PUBLIC_HARBOR_SEED_SERVERS`
 * (the runtime value from server.js wins over the build-time one); falls
 * back to `http://<host>:3000` for local dev.
 */
export const DEFAULT_SEED_SERVERS: string[] = (() => {
  const raw = (
    publicEnv(
      'EXPO_PUBLIC_HARBOR_SEED_SERVERS',
      process.env.EXPO_PUBLIC_HARBOR_SEED_SERVERS,
    ) ?? ''
  ).trim();
  const parsed = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return parsed.length > 0 ? parsed : [`http://${DEFAULT_HOST}:3000`];
})();

/** First seed server — used by identity onboarding helpers. */
export const DEFAULT_SERVER = DEFAULT_SEED_SERVERS[0]!;

/**
 * Comma-separated list of gRPC-web URLs for the notification service the
 * client registers push tokens with. Read from
 * `EXPO_PUBLIC_HARBOR_NOTIFICATION_SERVERS`; falls back to
 * `http://<host>:3001` for local dev (the notifications service's default
 * gRPC port).
 */
export const DEFAULT_NOTIFICATION_SERVERS: string[] = (() => {
  const raw = (
    publicEnv(
      'EXPO_PUBLIC_HARBOR_NOTIFICATION_SERVERS',
      process.env.EXPO_PUBLIC_HARBOR_NOTIFICATION_SERVERS,
    ) ?? ''
  ).trim();
  const parsed = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return parsed.length > 0 ? parsed : [`http://${DEFAULT_HOST}:3001`];
})();

/**
 * Comma-separated list of verifier-bot base URLs that 'Platform' claims
 * request verification from. Read from
 * `EXPO_PUBLIC_HARBOR_VERIFIER_SERVERS`; falls back to
 * `http://<host>:3002` for local dev (the verifier bot's default port).
 */
export const DEFAULT_VERIFIER_SERVERS: string[] = (() => {
  const raw = (
    publicEnv(
      'EXPO_PUBLIC_HARBOR_VERIFIER_SERVERS',
      process.env.EXPO_PUBLIC_HARBOR_VERIFIER_SERVERS,
    ) ?? ''
  ).trim();
  const parsed = raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter((s) => s.length > 0);
  return parsed.length > 0 ? parsed : [`http://${DEFAULT_HOST}:3002`];
})();

interface PolycentricProviderProps {
  children: ReactNode;
  loadingComponent?: ReactNode;
  onInitialized?: () => void;
}

function DefaultLoadingComponent() {
  const { theme } = useTheme();
  return (
    <View
      style={[
        theme.atoms.box.primary.bg,
        Atoms.flex_1,
        Atoms.align_center,
        Atoms.justify_center,
      ]}
    >
      {/* <ActivityIndicator /> */}
    </View>
  );
}

function DefaultErrorComponent({ error }: { error: Error }) {
  // The root stack, which hides the splash, never mounts on this path.
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 24,
      }}
    >
      <Text style={{ fontWeight: '600', marginBottom: 8 }}>
        Failed to start Polycentric
      </Text>
      <Text selectable>{error.message}</Text>
    </View>
  );
}

type Bootstrap = { client: PolycentricClient };

const BOOTSTRAP_KEY = '__polycentricBootstrap';
type BootstrapGlobal = typeof globalThis & {
  [BOOTSTRAP_KEY]?: Promise<Bootstrap>;
};

function bootstrapClient(): Promise<Bootstrap> {
  const global = globalThis as BootstrapGlobal;
  global[BOOTSTRAP_KEY] ??= (async () => {
    // A keypair always exists; onboarding creates or pairs the identity.
    const client = await createPolycentricClient({
      databaseName: 'polycentric.db',
      seedServers: DEFAULT_SEED_SERVERS,
      application: HARBOR_APPLICATION,
    });

    if (client.currentActor) {
      // Refresh from current local state
      useFollows.getState().refresh(client);
      useReposts.getState().refresh(client);
      useReactions.getState().refresh(client);
      useBlocks.getState().refresh(client);
      useCalendarStore.getState().refreshOwn(client);
    }

    return { client };
  })().catch((err) => {
    delete global[BOOTSTRAP_KEY];
    throw err;
  });
  return global[BOOTSTRAP_KEY];
}

/** Resolve the identity state of the client's current actor, if any. */
function resolveCurrentIdentity(
  client: PolycentricClient,
): IdentityState | null {
  const identity = client.currentActor?.identity;
  if (!identity) return null;

  const state = client.identityManager.resolveIdentity(identity);
  if (!state) {
    console.error(`Active identity ${identity} could not be resolved`);
  }

  return state;
}

/**
 * A counter that is incremented whenever the identity key changes, and the
 * previous value was non-null.
 */
function useIdentityGeneration(identityKey: string | null): number {
  const [generation, setGeneration] = useState(0);
  const [prevIdentity, setPrevIdentity] = useState(identityKey);

  if (prevIdentity !== identityKey) {
    setPrevIdentity(identityKey);
    if (prevIdentity) setGeneration((g) => g + 1);
  }

  return generation;
}

type ProviderState = {
  client: PolycentricClient | null;
  currentIdentity: IdentityState | null;
  isLoading: boolean;
  error: Error | null;
};

export function PolycentricProvider({
  children,
  loadingComponent,
  onInitialized,
}: PolycentricProviderProps) {
  const [state, setState] = useState<ProviderState>({
    client: null,
    currentIdentity: null,
    isLoading: true,
    error: null,
  });

  const { client, currentIdentity, isLoading, error } = state;

  const generation = useIdentityGeneration(
    currentIdentity?.identityKey ?? null,
  );

  // Route to the deep link carried by a tapped push notification, once the
  // router is mounted (provider initialized without error).
  useNotificationNavigation(!isLoading && !error);

  useEffect(() => {
    if (!isLoading) {
      onInitialized?.();
    }
  }, [isLoading, onInitialized]);

  useEffect(() => client?.startLiveSync(), [client]);

  const currentIdentityKey = currentIdentity?.identityKey;
  useEffect(() => {
    if (!client || !currentIdentityKey) return;
    void (async () => {
      try {
        const token = await registerForPushNotifications();
        if (!token) return;

        const actor = client.currentActor;
        if (actor?.identity !== currentIdentityKey) return;

        await actor.setDevicePushSubscriptions(DEFAULT_NOTIFICATION_SERVERS, {
          service: 'expo',
          token,
        });
      } catch (err) {
        console.warn('Push registration failed:', err);
      }
    })();
  }, [client, currentIdentityKey]);

  useEffect(() => {
    let cancelled = false;
    let ready: Bootstrap | null = null;

    const refresh = async ({ client }: Bootstrap) => {
      setState((s) => ({
        ...s,
        currentIdentity: resolveCurrentIdentity(client),
      }));

      // TODO: none of the store refreshes actually await anything.
      // They could all be made to be non-async.
      useCalendarStore.getState().refreshOwn(client);

      await Promise.all([
        useFollows.getState().refresh(client),
        useReposts.getState().refresh(client),
        useReactions.getState().refresh(client),
        useBlocks.getState().refresh(client),
      ]);
    };

    const handleActorChanged = async () => {
      if (cancelled || !ready) return;

      try {
        await refresh(ready);
      } catch (err) {
        console.error('Refresh after login failed:', err);
      }
    };

    /** Collect any servers that were removed, and drop data associated with those */
    const clearRemovedServers = ({ client }: Bootstrap, identity: string) => {
      const servers = client.identityManager.resolveIdentity(identity)?.servers;
      if (!servers) return;

      const issues = useEventPushIssuesStore.getState();
      const failures = useServerFailuresStore.getState();
      const recorded = new Set([
        ...Object.values(issues.issues[identity] ?? {}).map((i) => i.server),
        ...Object.keys(failures.failures[identity] ?? {}),
      ]);
      for (const server of recorded) {
        if (servers.includes(server)) continue;
        issues.clearServer(identity, server);
        failures.clearServer(identity, server);
      }
    };

    // Keep identity state up to date.
    const handleContentCreated = ({
      signedEvent,
      content,
    }: {
      signedEvent: { eventBytes: Uint8Array };
      content?: { contentBody: { oneofKind?: string } };
    }) => {
      if (cancelled || !ready) return;
      if (content?.contentBody.oneofKind !== 'identity') return;

      const { client } = ready;
      const event = v2.Event.fromBinary(signedEvent.eventBytes);
      const identity = event.key?.identity;

      if (!identity || identity !== client.currentActor?.identity) return;

      client.currentActor?.refreshServers();
      setState((s) => ({
        ...s,
        currentIdentity: resolveCurrentIdentity(client),
      }));

      clearRemovedServers(ready, identity);
    };

    // Refresh stores when we pull from remote servers
    const handlePulled = async (identityKey: string) => {
      if (cancelled || !ready) return;

      const { client } = ready;
      if (identityKey !== client.currentActor?.identity) return;

      client.currentActor.refreshServers();
      clearRemovedServers(ready, identityKey);

      try {
        await refresh(ready);
      } catch (err) {
        console.warn('Failed to refresh stores after pull:', err);
      }
    };

    const handlePushResults = (results: ServerPushResult[]) => {
      if (cancelled) return;
      const added = useEventPushIssuesStore.getState().record(results);
      useServerFailuresStore.getState().record(results);
      useLastSyncStore.getState().record(results);
      const active = ready?.client.currentActor?.identity;
      showPushIssueToasts(added.filter((i) => i.key.identity === active));
    };

    (async () => {
      try {
        const result = await bootstrapClient();
        if (cancelled) return;
        ready = result;

        const { client: c } = result;
        setState((s) => ({
          ...s,
          client: c,
          currentIdentity: resolveCurrentIdentity(c),
          isLoading: false,
        }));

        c.events.onActorChanged(handleActorChanged);
        c.events.onContentCreated(handleContentCreated);
        c.events.onPulled(handlePulled);
        c.events.onPushResults(handlePushResults);

        // Do an initial sync now that we have registered the listener.
        void c.currentActor?.sync().catch((syncError) => {
          console.warn('Initial Polycentric sync failed:', syncError);
        });
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to initialize PolycentricProvider:', err);
          setState((s) => ({
            ...s,
            error: err instanceof Error ? err : new Error(String(err)),
            isLoading: false,
          }));
        }
      }
    })();

    return () => {
      cancelled = true;
      ready?.client.events.offActorChanged(handleActorChanged);
      ready?.client.events.offContentCreated(handleContentCreated);
      ready?.client.events.offPulled(handlePulled);
      ready?.client.events.offPushResults(handlePushResults);
    };
  }, []);

  const refreshCurrentIdentity = useCallback(async () => {
    if (!client) return;
    setState((s) => ({
      ...s,
      currentIdentity: resolveCurrentIdentity(client),
    }));
  }, [client]);

  const value = useMemo<PolycentricContextValue | null>(() => {
    if (!client) return null;
    return {
      client,
      isLoading,
      isReady: !isLoading && !error,
      error,
      currentIdentity,
      refreshCurrentIdentity,
    };
  }, [client, isLoading, error, currentIdentity, refreshCurrentIdentity]);

  if (error) {
    return <DefaultErrorComponent error={error} />;
  }

  if (!value || isLoading) {
    return <>{loadingComponent ?? <DefaultLoadingComponent />}</>;
  }

  return (
    <PolycentricContext.Provider value={value}>
      {/* Remount everything when the generation changes. */}
      <Fragment key={generation}>{children}</Fragment>
    </PolycentricContext.Provider>
  );
}

export function useCurrentIdentity() {
  const { client, currentIdentity } = usePolycentricContext();

  const activeIdentityKey = currentIdentity?.identityKey ?? null;

  return {
    identity: currentIdentity,
    identityKey: activeIdentityKey,
    hasIdentity: !!activeIdentityKey,
    client,
  };
}

export function useUsername(
  identityKey: string | null | undefined,
  options?: { fallbackName?: string | null },
): string {
  const profile = useProfile(identityKey, {
    // Identity without profile events has nothing to cache, and would
    // otherwise never resolve
    fetchMode: FetchMode.OfflineFirst,
  });
  if (profile.name) return profile.name;
  if (options?.fallbackName) return options.fallbackName;
  if (profile.isLoading) return '…';
  // An empty fallback reaches here too, and hides the default name.
  return options?.fallbackName ?? DEFAULT_IDENTITY_NAME;
}

/**
 * False when the client runs on the in-memory storage fallback (private
 * browsing) — identities created there would be lost on reload, so
 * signup/pairing should not be offered.
 */
export function useIsStoragePersistent(): boolean {
  const { client } = usePolycentric();
  return client.persistentStorage;
}
