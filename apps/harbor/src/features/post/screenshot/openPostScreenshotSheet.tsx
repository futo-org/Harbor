import { useActionMenuSheetStore } from '@/src/common/components/ActionMenu/ActionMenuSheet';
import { toast } from '@/src/common/components/toast/useToast';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import {
  copyPostScreenshot,
  type PostScreenshot,
  savePostScreenshot,
  sharePostScreenshot,
} from './capturePostScreenshot';
import { PostScreenshotPreview } from './PostScreenshotPreview';
import { usePostScreenshotStore } from './usePostScreenshotStore';

// Native only: web has no action menu sheet
export async function openPostScreenshotSheet(post: PostData) {
  const screenshotRequest = usePostScreenshotStore
    .getState()
    .requestPostScreenshot(post);

  if (!screenshotRequest) return;

  let screenshot: PostScreenshot;

  try {
    screenshot = await screenshotRequest;
  } catch (err: unknown) {
    console.warn('Failed to capture the post screenshot:', err);
    toast.error("Couldn't take the screenshot");

    return;
  }

  useActionMenuSheetStore.getState().openFor(
    [
      {
        label: 'Share',
        icon: 'share',
        onPress: () =>
          handOffPostScreenshot('share', () => sharePostScreenshot(screenshot)),
      },
      {
        label: 'Save',
        icon: 'download',
        onPress: () =>
          handOffPostScreenshot('save', () => savePostScreenshot(screenshot)),
      },
      {
        label: 'Copy',
        icon: 'copy',
        onPress: () =>
          handOffPostScreenshot('copy', () => copyPostScreenshot(screenshot)),
      },
    ],
    <PostScreenshotPreview screenshot={screenshot} />,
  );
}

async function handOffPostScreenshot(
  action: string,
  handOff: () => Promise<void>,
) {
  try {
    await handOff();
  } catch (err: unknown) {
    console.warn(`Failed to ${action} the post screenshot:`, err);
    toast.error(`Couldn't ${action} the screenshot`);
  }
}
