import { toast } from '@/src/common/components/toast/useToast';
import { downloadImageToCache } from './downloadImageToCache';
import type { ResolvedImageSource } from './resolveImageSources';
import { saveImageToPhotos } from './saveImageToPhotos';

export async function saveImage(source: ResolvedImageSource) {
  try {
    const file = await downloadImageToCache(source);

    await saveImageToPhotos(file.uri);
  } catch (err: unknown) {
    console.warn('Failed to save the image:', err);
    toast.error("Couldn't save the image");
  }
}
