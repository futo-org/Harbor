import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';
import type { RefObject } from 'react';
import type { ViewInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';

const SCREENSHOT_SCALE = 2;

export async function savePostScreenshot(
  cardRef: RefObject<ViewInstance | null>,
  fileName: string,
  cardSize: { width: number; height: number },
) {
  const base64 = await captureRef(cardRef, {
    format: 'png',
    result: 'base64',
    width: cardSize.width * SCREENSHOT_SCALE,
    height: cardSize.height * SCREENSHOT_SCALE,
    sizeUnit: 'px',
  });
  const file = new File(Paths.cache, fileName);

  await file.write(base64, { encoding: 'base64' });
  await shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
}
