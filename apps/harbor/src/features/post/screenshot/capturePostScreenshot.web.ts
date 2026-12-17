import { domToBlob } from 'modern-screenshot';
import type { RefObject } from 'react';
import type { ViewInstance } from 'react-native';
import { toast } from '@/src/common/components/toast/useToast';
import { PHYS_CHUNK, SCREENSHOT_SCALE } from './capturePostScreenshot.shared';
import { buildPngChunk, replacePngChunks } from './replacePngChunks';

// Rendering intent 0 (perceptual)
const SRGB_CHUNK = buildPngChunk('sRGB', new Uint8Array([0]));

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
        const width = text.style.width;
        let element: HTMLElement | null = text;

        // Stop at wider containers, such as the play button around its icon.
        while (element && element !== clone && element.style.width === width) {
          element.style.width = 'auto';
          if (!element.matches(':only-child')) break;
          element = element.parentElement;
        }
      }
    },
  });
  const png = new Uint8Array(await blob.arrayBuffer());

  return new File(
    [
      replacePngChunks(
        png,
        // Chrome's encoder writes no color chunk, but the canvas content is sRGB
        [SRGB_CHUNK, PHYS_CHUNK],
        // Safari writes its own sRGB; modern-screenshot writes 96 DPI times the scale
        ['sRGB', 'pHYs'],
      ),
    ],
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

export async function copyPostScreenshot(screenshot: PostScreenshot) {
  await navigator.clipboard.write([
    new ClipboardItem({ 'image/png': screenshot }),
  ]);
  toast.success('Copied to clipboard');
}
