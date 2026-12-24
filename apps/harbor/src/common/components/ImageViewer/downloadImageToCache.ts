import { File, Paths } from 'expo-file-system';
import type { ResolvedImageSource } from './resolveImageSources';

const EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export async function downloadImageToCache(
  source: ResolvedImageSource,
): Promise<File> {
  const extension = source.mimeType && EXTENSION_BY_MIME_TYPE[source.mimeType];
  if (!extension) throw new Error(`Unsupported image type: ${source.mimeType}`);

  // Blob URLs end in the image's digest, the same on every server
  const digestKey = source.uris[0]?.split('/').pop();
  if (!digestKey) throw new Error('Image has no URL');

  const file = new File(Paths.cache, `${digestKey}.${extension}`);
  if (file.exists) return file;

  // Android writes the download straight to its destination, so a failed
  // one would leave a partial file that the `exists` check above reuses
  const partialFile = new File(Paths.cache, `${file.name}.part`);
  let lastError: unknown;

  for (const url of source.uris) {
    try {
      await File.downloadFileAsync(url, partialFile, { idempotent: true });
      await partialFile.move(file);
      return file;
    } catch (err: unknown) {
      lastError = err;
    }
  }

  throw lastError;
}
