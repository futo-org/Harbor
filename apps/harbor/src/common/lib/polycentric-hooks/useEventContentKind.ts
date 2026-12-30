import { FetchMode, Query, v2 } from '@polycentric/react-native-sdk';
import { useMemo } from 'react';
import { useQuery } from '@/src/common/query/hooks/useQuery';
import { type ContentKind, contentKind, getKeyFingerprint } from './helpers';

/**
 * Queries and returns the type of event referenced by an event key.
 * `isLoading` reflects the `isLoading` field of the query for the event.
 */
export function useEventContentKind(eventKey: v2.EventKey | null): {
  kind: ContentKind | null;
  isLoading: boolean;
} {
  const keyFingerprint = eventKey
    ? getKeyFingerprint(eventKey.signedBy)
    : undefined;
  const active = !!eventKey && !!keyFingerprint;

  const query = useQuery(
    [
      'event-bundle',
      String(eventKey?.collection ?? ''),
      eventKey?.identity ?? '',
      keyFingerprint ?? '',
      eventKey?.sequence.toString() ?? '',
    ],
    new Query.GetEvent({
      identity: eventKey?.identity ?? '',
      collection: eventKey?.collection ?? 0,
      sequence: eventKey?.sequence ?? 0n,
      signerKeyPrefix: keyFingerprint,
    }),
    { fetchMode: FetchMode.OfflineFirst },
    active,
  );

  const kind = useMemo(() => {
    if (!active || !query.data?.byteLength) return null;
    try {
      return contentKind(v2.EventBundle.fromBinary(new Uint8Array(query.data)));
    } catch {
      return null;
    }
  }, [active, query.data]);

  return { kind, isLoading: query.isLoading };
}
