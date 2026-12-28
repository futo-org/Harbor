import { shareAsync } from 'expo-sharing';
import { toast } from '@/src/common/components/toast/useToast';
import { downloadImageToCache } from './downloadImageToCache';
import type { ResolvedImageSource } from './resolveImageSources';

export async function shareImage(source: ResolvedImageSource) {
  try {
    const file = await downloadImageToCache(source);
    await shareAsync(file.uri);
  } catch (err: unknown) {
    console.warn('Failed to share the image:', err);
    toast.error("Couldn't share the image");
  }
}
