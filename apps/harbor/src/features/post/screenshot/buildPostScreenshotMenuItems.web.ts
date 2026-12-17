import type { ActionMenuItem } from '@/src/common/components/ActionMenu/ActionMenuSheet';
import { toast } from '@/src/common/components/toast/useToast';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { canShareFiles } from '@/src/common/util/nativeShareUrl';
import {
  savePostScreenshot,
  sharePostScreenshot,
} from './capturePostScreenshot';
import { usePostScreenshotStore } from './usePostScreenshotStore';

export function buildPostScreenshotMenuItems(
  post: PostData,
): (ActionMenuItem | false)[] {
  return [
    canShareFiles && {
      label: 'Share screenshot',
      icon: 'image',
      onPress: () => handOffPostScreenshot(post, 'share'),
    },
    {
      label: 'Save screenshot',
      icon: 'download',
      onPress: () => handOffPostScreenshot(post, 'save'),
    },
  ];
}

async function handOffPostScreenshot(post: PostData, action: 'share' | 'save') {
  const screenshot = usePostScreenshotStore
    .getState()
    .requestPostScreenshot(post);

  if (!screenshot) return;

  try {
    const handOff =
      action === 'share' ? sharePostScreenshot : savePostScreenshot;

    await handOff(await screenshot);
  } catch (err: unknown) {
    console.warn(`Failed to ${action} the post screenshot:`, err);
    toast.error(`Couldn't ${action} the screenshot`);
  }
}
