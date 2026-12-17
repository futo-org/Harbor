import { domToBlob } from 'modern-screenshot';
import type { RefObject } from 'react';
import type { ViewInstance } from 'react-native';

const SCREENSHOT_SCALE = 2;
// Length 1, type `sRGB`, rendering intent 0 (perceptual), CRC
const SRGB_CHUNK = new Uint8Array([
  0x00, 0x00, 0x00, 0x01, 0x73, 0x52, 0x47, 0x42, 0x00, 0xae, 0xce, 0x1c, 0xe9,
]);

export type PostScreenshot = File;

export async function capturePostScreenshot(
  cardRef: RefObject<ViewInstance | null>,
  name: string,
): Promise<PostScreenshot> {
  // react-native-web refs are DOM elements
  const card = cardRef.current as unknown as HTMLElement;
  const blob = await domToBlob(card, {
    type: 'image/png',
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
  const png = new Uint8Array(await blob.arrayBuffer());

  // Chrome's encoder writes no color chunk, but the canvas content is sRGB.
  // The chunk goes right after IHDR: the 8-byte signature + the 25-byte IHDR
  return new File(
    [png.subarray(0, 33), SRGB_CHUNK, png.subarray(33)],
    `${name}.png`,
    { type: 'image/png' },
  );
}

export async function sharePostScreenshot(screenshot: PostScreenshot) {
  try {
    await navigator.share({ files: [screenshot] });
  } catch (err: unknown) {
    // The user closed the share sheet
    if (err instanceof DOMException && err.name === 'AbortError') return;

    throw err;
  }
}

export async function savePostScreenshot(screenshot: PostScreenshot) {
  const url = URL.createObjectURL(screenshot);
  const link = document.createElement('a');

  link.href = url;
  link.download = screenshot.name;
  link.click();
  // Revoked once the click is handled: revoking right away can cancel the
  // download in some browsers
  setTimeout(() => URL.revokeObjectURL(url));
}
