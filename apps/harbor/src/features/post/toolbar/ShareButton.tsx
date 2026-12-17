import { ActionMenu } from '@/src/common/components/ActionMenu/ActionMenu';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { useCopyToClipboard } from '@/src/common/lib/useCopyToClipboard';
import { useInsideScreenshot } from '@/src/common/lib/useInsideScreenshot';
import { canShareUrl, nativeShareUrl } from '@/src/common/util/nativeShareUrl';
import { buildPostLink } from '../buildPostLink';
import { buildPostScreenshotMenuItems } from '../screenshot/buildPostScreenshotMenuItems';
import PostActionButton from './PostActionButton';

type ShareButtonProps = { post: PostData };

export default function ShareButton({ post }: ShareButtonProps) {
  const { insideScreenshot } = useInsideScreenshot();
  const { copyToClipboard } = useCopyToClipboard({ showToast: true });
  const isScreenshotAllowed = !post.labels?.length;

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
        ...(isScreenshotAllowed ? buildPostScreenshotMenuItems(post) : []),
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
