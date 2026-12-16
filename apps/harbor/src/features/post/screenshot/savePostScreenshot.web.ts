import { domToPng } from 'modern-screenshot';
import type { RefObject } from 'react';
import type { ViewInstance } from 'react-native';

// 2x the card's 500x500 layout
const SCREENSHOT_SCALE = 2;
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
// Length 1, type `sRGB`, rendering intent 0 (perceptual), CRC
const SRGB_CHUNK = '\x00\x00\x00\x01sRGB\x00\xae\xce\x1c\xe9';

export async function savePostScreenshot(
  cardRef: RefObject<ViewInstance | null>,
  sequence: string,
) {
  // react-native-web refs are DOM elements
  const card = cardRef.current as unknown as HTMLElement;
  const dataUrl = await domToPng(card, {
    scale: SCREENSHOT_SCALE,
    onCloneNode(clone) {
      if (!(clone instanceof HTMLElement)) return;

      // Firefox on Linux can draw text wider in the SVG than the copied DOM widths.
      // React Native Web renders top-level Text with dir="auto".
      for (const text of clone.querySelectorAll<HTMLElement>(
        'div[dir="auto"]',
      )) {
        let element: HTMLElement | null = text;

        while (element && element !== clone) {
          element.style.width = 'auto';
          if (!element.matches(':only-child')) break;
          element = element.parentElement;
        }
      }
    },
  });
  const png = atob(dataUrl.slice(PNG_DATA_URL_PREFIX.length));
  const link = document.createElement('a');

  // Chrome's encoder writes no color chunk, but the canvas content is sRGB.
  // The chunk goes right after IHDR: the 8-byte signature + the 25-byte IHDR
  link.href = `${PNG_DATA_URL_PREFIX}${btoa(png.slice(0, 33) + SRGB_CHUNK + png.slice(33))}`;
  link.download = `post-${sequence}-${getWebTarget()}-${Date.now()}.png`;
  link.click();
}

function getWebTarget() {
  const { userAgent } = navigator;
  const os = userAgent
    .match(/Android|iPhone|iPad|Macintosh|Linux/i)?.[0]
    .toLowerCase();
  const browser = userAgent.match(/Firefox|Chrome|Safari/i)?.[0].toLowerCase();

  return `${os === 'macintosh' ? 'macos' : (os ?? 'web')}-${browser ?? 'browser'}`;
}
