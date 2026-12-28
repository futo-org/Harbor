import * as DocumentPicker from 'expo-document-picker';
import { ImageManipulator } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { toast } from '@/src/common/components/toast/useToast';
import { IMAGE_PICKER_DEFAULT_OPTIONS } from '@/src/common/lib/images/loadBoundedImage';

export async function pickImage(
  source: 'camera' | 'library' | 'files',
): Promise<{ uri: string; width: number; height: number } | null> {
  if (source === 'files') return pickImageFile();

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

async function pickImageFile() {
  const result = await DocumentPicker.getDocumentAsync({ type: 'image/*' });
  const file = result.canceled ? null : result.assets[0];
  if (!file) return null;

  try {
    // The document picker gives no dimensions; the manipulator's decode gives the upright size its crop works in
    const decoded = await ImageManipulator.manipulate(file.uri).renderAsync();
    const { width, height } = decoded;

    decoded.release();

    return { uri: file.uri, width, height };
  } catch (cause) {
    console.error('image file decode failed', cause);
    toast.error('Could not open this image.');
    return null;
  }
}
