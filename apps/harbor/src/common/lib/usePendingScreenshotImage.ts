import { useContext, useId, useLayoutEffect } from 'react';
import { ScreenshotContext } from './ScreenshotContext';

/**
 * Holds a screenshot back until the image settles: call `settleImage` from
 * the image's `onDisplay` and `onError`. Outside a screenshot, it does
 * nothing.
 */
export function usePendingScreenshotImage(uri: string | undefined) {
  const pendingImages = useContext(ScreenshotContext);
  const id = useId();

  useLayoutEffect(() => {
    if (!pendingImages || !uri) return;

    pendingImages.add(id);

    return () => {
      pendingImages.delete(id);
    };
  }, [pendingImages, id, uri]);

  return {
    settleImage: () => {
      pendingImages?.delete(id);
    },
  };
}
