import type { v2 } from '@polycentric/react-native-sdk';
import { pickImageVariant } from '@/src/common/lib/polycentric-hooks/helpers';

export type ImageViewerInput =
  | v2.Media
  | v2.ImageSet
  | { uri: string; aspectRatio?: number };

/** Pull the largest available variant for the viewer. */
export const VIEWER_TARGET = 2048;

type BlobDigest = NonNullable<NonNullable<v2.Image['blob']>['digest']>;

export type ResolvedImageSource = {
  uris: string[];
  aspectRatio?: number;
  mimeType?: string;
};

/**
 * Resolve the image source from an array of mixed inputs. `target` picks
 * the variant size (defaults to the full-screen viewer's). An image that
 * can't be resolved is `null`, not dropped, so indices match `media`.
 */
export function resolveImageSources(
  media: ImageViewerInput[],
  blobUrls: (digest: BlobDigest) => string[],
  target: number = VIEWER_TARGET,
): (ResolvedImageSource | null)[] {
  return media.map((image): ResolvedImageSource | null => {
    if ('uri' in image) {
      return { uris: [image.uri], aspectRatio: image.aspectRatio };
    }

    const variant = pickImageVariant(image, target);
    const digest = variant?.blob?.digest;
    if (!digest) return null;

    const uris = blobUrls(digest);
    if (uris.length === 0) return null;

    const w = variant.width || 1;
    const h = variant.height || 1;

    return { uris, aspectRatio: w / h, mimeType: variant.blob?.mimeType };
  });
}
