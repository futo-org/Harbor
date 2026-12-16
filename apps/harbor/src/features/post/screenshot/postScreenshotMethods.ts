import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';
import type { RefObject } from 'react';
import type { ViewInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';

// 2x the card's 500x500 layout
const SCREENSHOT_SIZE_PX = 1000;

export const postScreenshotMethods = [
  {
    label: 'Screenshot (view-shot)',
    saveScreenshot: async (cardRef: RefObject<ViewInstance | null>) => {
      const base64 = await captureRef(cardRef, {
        format: 'png',
        result: 'base64',
        width: SCREENSHOT_SIZE_PX,
        height: SCREENSHOT_SIZE_PX,
        sizeUnit: 'px',
      });
      const file = new File(Paths.cache, 'post-view-shot.png');

      file.write(base64, { encoding: 'base64' });
      await shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
    },
  },
];
