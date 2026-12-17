import { ActionMenu } from '@/src/common/components/ActionMenu/ActionMenu';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { useCopyToClipboard } from '@/src/common/lib/useCopyToClipboard';
import { useInsideScreenshot } from '@/src/common/lib/useInsideScreenshot';
import { canShareUrl, nativeShareUrl } from '@/src/common/util/nativeShareUrl';
import { buildPostLink } from '../buildPostLink';
import { usePostScreenshotStore } from '../screenshot/usePostScreenshotStore';
import PostActionButton from './PostActionButton';

type ShareButtonProps = { post: PostData };

export default function ShareButton({ post }: ShareButtonProps) {
  const { insideScreenshot } = useInsideScreenshot();
  const { copyToClipboard } = useCopyToClipboard({ showToast: true });
  const requestPostScreenshot = usePostScreenshotStore(
    (s) => s.requestPostScreenshot,
  );

  if (insideScreenshot) return null;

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
        !post.labels?.length && {
          label: 'Share screenshot',
          icon: 'image',
          onPress: () => requestPostScreenshot(post),
        },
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
