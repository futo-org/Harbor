import * as ImagePicker from 'expo-image-picker';
import { toast } from '@/src/common/components/toast/useToast';
import { IMAGE_PICKER_DEFAULT_OPTIONS } from '@/src/common/lib/images/loadBoundedImage';

export async function pickImage(
  source: 'camera' | 'library',
): Promise<ImagePicker.ImagePickerAsset | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      toast.error('Camera permission is required to take a photo.');
      return null;
    }
  }

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(IMAGE_PICKER_DEFAULT_OPTIONS)
      : await ImagePicker.launchImageLibraryAsync(IMAGE_PICKER_DEFAULT_OPTIONS);

  return result.canceled ? null : (result.assets[0] ?? null);
}
