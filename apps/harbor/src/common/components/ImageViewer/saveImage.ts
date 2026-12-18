import * as Application from 'expo-application';
import * as MediaLibrary from 'expo-media-library';
import { Linking } from 'react-native';
import { toast } from '@/src/common/components/toast/useToast';
import { APP_NAME } from '@/src/common/constants/constants';
import { isAndroid } from '@/src/common/util/platform';
import { downloadImageToCache } from './downloadImageToCache';
import { GALLERY_APP_NAME, openGalleryApp } from './openGalleryApp';
import type { ResolvedImageSource } from './resolveImageSources';

export async function saveImage(source: ResolvedImageSource) {
  try {
    const { granted } = await MediaLibrary.requestPermissionsAsync(true);

    if (!granted) {
      toast.warning('Allow photo access in Settings', {
        onPress: () => void Linking.openSettings(),
      });

      return;
    }

    const file = await downloadImageToCache(source);

    if (isAndroid) {
      // Saves to Pictures/<app name>/. Without an album, Android saves to
      // DCIM/, which galleries list as "Camera"
      await MediaLibrary.Album.create(Application.applicationName ?? APP_NAME, [
        file.uri,
      ]);
    } else {
      // No album on iOS: adding to one needs full Photos access, so this
      // saves to the main library
      await MediaLibrary.Asset.create(file.uri);
    }

    toast.success(`Saved to ${GALLERY_APP_NAME}`, {
      onPress: () => void openGalleryApp(),
    });
  } catch (err: unknown) {
    console.warn('Failed to save the image:', err);
    toast.error("Couldn't save the image");
  }
}
