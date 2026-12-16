import { snapdom } from '@zumer/snapdom';
import { toPng } from 'html-to-image';
import { domToPng } from 'modern-screenshot';
import type { RefObject } from 'react';
import type { ViewInstance } from 'react-native';

// 2x the card's 500x500 layout
const SCREENSHOT_SCALE = 2;
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
// Length 1, type `sRGB`, rendering intent 0 (perceptual), CRC
const SRGB_CHUNK = '\x00\x00\x00\x01sRGB\x00\xae\xce\x1c\xe9';

export const postScreenshotMethods = [
  {
    label: 'Screenshot (modern-screenshot)',
    saveScreenshot: async (cardRef: RefObject<ViewInstance | null>) => {
      downloadPng(
        await domToPng(getCardElement(cardRef), { scale: SCREENSHOT_SCALE }),
        'post-modern-screenshot.png',
      );
    },
  },
  {
    label: 'Screenshot (html-to-image)',
    saveScreenshot: async (cardRef: RefObject<ViewInstance | null>) => {
      downloadPng(
        await toPng(getCardElement(cardRef), {
          pixelRatio: SCREENSHOT_SCALE,
        }),
        'post-html-to-image.png',
      );
    },
  },
  {
    label: 'Screenshot (SnapDOM)',
    saveScreenshot: async (cardRef: RefObject<ViewInstance | null>) => {
      const canvas = await snapdom.toCanvas(getCardElement(cardRef), {
        scale: SCREENSHOT_SCALE,
        dpr: 1,
        embedFonts: true,
      });
      downloadPng(canvas.toDataURL(), 'post-snapdom.png');
    },
  },
];

// react-native-web refs are DOM elements
function getCardElement(cardRef: RefObject<ViewInstance | null>) {
  return cardRef.current as unknown as HTMLElement;
}

function downloadPng(dataUrl: string, fileName: string) {
  const png = atob(dataUrl.slice(PNG_DATA_URL_PREFIX.length));
  const link = document.createElement('a');

  // Chrome's encoder writes no color chunk, but the canvas content is sRGB.
  // The chunk goes right after IHDR: the 8-byte signature + the 25-byte IHDR
  link.href = `${PNG_DATA_URL_PREFIX}${btoa(png.slice(0, 33) + SRGB_CHUNK + png.slice(33))}`;
  link.download = fileName;
  link.click();
}
