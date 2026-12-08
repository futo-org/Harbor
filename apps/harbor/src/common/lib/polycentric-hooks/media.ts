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
 * Obtain a list of URLs that can be fetched to retrieve a blob.
 */
export function blobUrls(
  { client, actor }: MediaSource,
  digest: v2.ContentDigest,
): string[] {
  const servers = client.resolveServersFor(actor);
  return servers.map((s) => client.blobUrl(s, digest));
}

/**
 * Obtain a list of URLs that can be fetched to retrieve an image through
 * polycentric server proxies.
 */
export function proxiedImageUrls(
  { client, actor }: MediaSource,
  imageUrl: string,
): string[] {
  const servers = client.resolveServersFor(actor);
  return servers.map((s) => client.imageProxyUrl(s, imageUrl));
}
