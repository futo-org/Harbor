import { startActivityAsync } from 'expo-intent-launcher';
import { Linking } from 'react-native';
import { isIOS } from '@/src/common/util/platform';

export const GALLERY_APP_NAME = isIOS ? 'Photos' : 'Gallery';

export async function openGalleryApp() {
  try {
    if (isIOS) {
      // Undocumented, but the only way to open Photos
      await Linking.openURL('photos-redirect://');
    } else {
      await startActivityAsync('android.intent.action.MAIN', {
        category: 'android.intent.category.APP_GALLERY',
        // Intent.FLAG_ACTIVITY_NEW_TASK: without it, the gallery opens inside
        // Harbor's task instead of as its own app
        flags: 0x10000000,
      });
    }
  } catch (err: unknown) {
    console.warn('Failed to open the gallery app:', err);
  }
}
