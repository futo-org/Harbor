import { Portal } from '@rn-primitives/portal';
import { useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';
import { toast } from '@/src/common/components/toast/useToast';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { ScreenshotContext } from '@/src/common/lib/ScreenshotContext';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { Atoms } from '@/src/common/theme/tokens';
import { Post } from '../Post';
import { savePostScreenshot } from './savePostScreenshot';

const IMAGE_TIMEOUT_MS = 1000;

type PostScreenshotCaptureProps = {
  post: PostData;
  onDone: () => void;
};

export function PostScreenshotCapture({
  post,
  onDone,
}: PostScreenshotCaptureProps) {
  const styles = useStyles();
  const cardRef = useRef<ViewInstance>(null);
  const [pendingImages] = useState(() => new Set<string>());

  const onCardLayout = async () => {
    try {
      const deadline = Date.now() + IMAGE_TIMEOUT_MS;

      while (pendingImages.size) {
        if (Date.now() >= deadline) throw new Error('Images timed out');
        await new Promise(requestAnimationFrame);
      }

      await savePostScreenshot(cardRef, String(post.sequence));
    } catch (err: unknown) {
      console.warn('Failed to save the post screenshot:', err);
      toast.error("Couldn't save the screenshot");
    } finally {
      onDone();
    }
  };

  return (
    <Portal name="post-screenshot">
      <View
        ref={cardRef}
        collapsable={false}
        onLayout={onCardLayout}
        style={styles.card}
      >
        <ScreenshotContext value={pendingImages}>
          <Post post={post} compactLinkPreview />
        </ScreenshotContext>
      </View>
    </Portal>
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    // Hidden behind the screens, not off-screen: lazy images (the avatar)
    // only load inside the viewport
    card: [
      Atoms.absolute,
      Atoms.items_center,
      Atoms.justify_center,
      theme.atoms.box.primary.bg,
      { left: 0, top: 0, zIndex: -1, width: 500, height: 500 },
    ],
  }),
);
