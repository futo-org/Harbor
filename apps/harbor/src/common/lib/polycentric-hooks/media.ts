import type {
  PolycentricActor,
  PolycentricClient,
  v2,
} from '@polycentric/react-native-sdk';

/**
 * The servers to retrieve media from can be sourced from an actor or client.
 */
export type MediaSource = {
  client: PolycentricClient;
  actor?: PolycentricActor | null;
};

/**
 * Obtain the list of servers to retrieve blobs or images from.
 */
export function resolveMediaServers({ client, actor }: MediaSource): string[] {
  if (actor) {
    return [...actor.servers];
  } else {
    return [...client.seedServers];
  }
}

/**
 * Obtain a list of URLs that can be fetched to retrieve a blob.
 */
export function blobUrls(
  source: MediaSource,
  digest: v2.ContentDigest,
): string[] {
  const servers = resolveMediaServers(source);
  return servers.map((s) => source.client.blobUrl(s, digest));
}

/**
 * Obtain a list of URLs that can be fetched to retrieve an image through
 * polycentric server proxies.
 */
export function proxiedImageUrls(
  source: MediaSource,
  imageUrl: string,
): string[] {
  const servers = resolveMediaServers(source);
  return servers.map((s) => source.client.imageProxyUrl(s, imageUrl));
}
