import { ActionMenu } from '@/src/common/components/ActionMenu/ActionMenu';
import type { ActionMenuItem } from '@/src/common/components/ActionMenu/ActionMenuSheet';
import { toast } from '@/src/common/components/toast/useToast';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { useCopyToClipboard } from '@/src/common/lib/useCopyToClipboard';
import { useInsideScreenshot } from '@/src/common/lib/useInsideScreenshot';
import {
  canShareFiles,
  canShareUrl,
  nativeShareUrl,
} from '@/src/common/util/nativeShareUrl';
import { isWeb } from '@/src/common/util/platform';
import { buildPostLink } from '../buildPostLink';
import {
  savePostScreenshot,
  sharePostScreenshot,
} from '../screenshot/capturePostScreenshot';
import { openPostScreenshotSheet } from '../screenshot/openPostScreenshotSheet';
import { usePostScreenshotStore } from '../screenshot/usePostScreenshotStore';
import PostActionButton from './PostActionButton';

type ShareButtonProps = { post: PostData };

export default function ShareButton({ post }: ShareButtonProps) {
  const { insideScreenshot } = useInsideScreenshot();
  const { copyToClipboard } = useCopyToClipboard({ showToast: true });
  const isScreenshotAllowed = !post.labels?.length;

  if (insideScreenshot) return null;

  const screenshotItems: (ActionMenuItem | false)[] = isScreenshotAllowed
    ? isWeb
      ? [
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
        ]
      : [
          {
            label: 'Screenshot',
            icon: 'image',
            onPress: () => openPostScreenshotSheet(post),
          },
        ]
    : [];

  return (
    <ActionMenu
      asChild
      align="start"
      side="top"
      items={[
        {
          label: 'Copy link',
          icon: 'copy',
          onPress: () => copyToClipboard(buildPostLink(post)),
        },
        canShareUrl && {
          label: 'Share link',
          icon: 'share',
          onPress: () => nativeShareUrl(buildPostLink(post)),
        },
        ...screenshotItems,
      ]}
    >
      <PostActionButton
        icon="share"
        accessibilityLabel="Share"
        allowSignedOut
      />
    </ActionMenu>
  );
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
