import { Portal } from '@rn-primitives/portal';
import { type RefObject, useRef } from 'react';
import { View, type ViewInstance } from 'react-native';
import { toast } from '@/src/common/components/toast/useToast';
import { StillVideosContext } from '@/src/common/components/Video/StillVideosContext';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { Atoms } from '@/src/common/theme/tokens';
import { Post } from '../Post';

const CAPTURE_DELAY_MS = 1000;

type PostScreenshotCaptureProps = {
  post: PostData;
  saveScreenshot: (cardRef: RefObject<ViewInstance | null>) => Promise<void>;
  onDone: () => void;
};

export function PostScreenshotCapture({
  post,
  saveScreenshot,
  onDone,
}: PostScreenshotCaptureProps) {
  const styles = useStyles();
  const cardRef = useRef<ViewInstance>(null);

  const onCardLayout = async () => {
    try {
      // Gives images (the avatar) time to load before the capture
      await new Promise((resolve) => setTimeout(resolve, CAPTURE_DELAY_MS));
      await saveScreenshot(cardRef);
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
        <StillVideosContext value>
          <Post post={post} compactLinkPreview />
        </StillVideosContext>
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
