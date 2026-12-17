import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';
import type { RefObject } from 'react';
import type { ViewInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { saveImageToPhotos } from '@/src/common/components/ImageViewer/saveImageToPhotos';
import { toast } from '@/src/common/components/toast/useToast';
import { buildPhysChunk, replacePngChunks } from './replacePngChunks';

const SCREENSHOT_SCALE = 2;
const PHYS_CHUNK = buildPhysChunk(SCREENSHOT_SCALE);

/** The captured PNG: a cache file URI on native, a `File` on web. */
export type PostScreenshot = string;

export async function capturePostScreenshot(
  cardRef: RefObject<ViewInstance | null>,
  name: string,
  cardSize: { width: number; height: number },
): Promise<PostScreenshot> {
  const path = await captureRef(cardRef, {
    format: 'png',
    result: 'tmpfile',
    width: cardSize.width * SCREENSHOT_SCALE,
    height: cardSize.height * SCREENSHOT_SCALE,
    sizeUnit: 'px',
  });

  // iOS returns a bare path
  const screenshot = new File(
    path.startsWith('file://') ? path : `file://${path}`,
  );

  // Moved instead of passing `fileName`: view-shot adds a unique suffix to it
  await screenshot.move(new File(Paths.cache, `${name}.png`), {
    overwrite: true,
  });
  await screenshot.write(
    replacePngChunks(
      await screenshot.bytes(),
      [PHYS_CHUNK],
      // iOS writes the screen's scale (3x on most iPhones) to pHYs and eXIf.
      // iDOT holds byte offsets to the image data, which the rewrite can shift
      ['pHYs', 'eXIf', 'iDOT'],
    ),
  );

  return screenshot.uri;
}

export async function sharePostScreenshot(screenshot: PostScreenshot) {
  await shareAsync(screenshot, { mimeType: 'image/png', UTI: 'public.png' });
}

export async function savePostScreenshot(screenshot: PostScreenshot) {
  await saveImageToPhotos(screenshot);
}

// Native only: the web sheet has no Copy
export async function copyPostScreenshot(screenshot: PostScreenshot) {
  await Clipboard.setImageAsync(await new File(screenshot).base64());
  toast.success('Copied to clipboard');
}
