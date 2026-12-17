import { useRef, useState } from 'react';
import { type LayoutChangeEvent, View, type ViewInstance } from 'react-native';
import { shortenIdentityId } from '@/src/common/lib/polycentric-hooks/helpers';
import { ScreenshotContext } from '@/src/common/lib/ScreenshotContext';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { Atoms } from '@/src/common/theme/tokens';
import { Post } from '../Post';
import { capturePostScreenshot } from './capturePostScreenshot';
import {
  type PostScreenshotRequest,
  usePostScreenshotStore,
} from './usePostScreenshotStore';

const CARD_WIDTH = 500;
const IMAGE_TIMEOUT_MS = 1000;

export function PostScreenshotHost() {
  const request = usePostScreenshotStore((state) => state.request);
  return request ? <PostScreenshotCard request={request} /> : null;
}

function PostScreenshotCard({ request }: { request: PostScreenshotRequest }) {
  const { post } = request;
  const styles = useStyles();
  const cardRef = useRef<ViewInstance>(null);
  const cardSize = useRef({ width: 0, height: 0 });
  const [pendingImages] = useState(() => new Set<string>());
  const finishPostScreenshot = usePostScreenshotStore(
    (state) => state.finishPostScreenshot,
  );

  const onCardLayout = (event: LayoutChangeEvent) => {
    const isFirstLayout = !cardSize.current.width;

    // The height can still change while images load
    cardSize.current = event.nativeEvent.layout;

    if (isFirstLayout) void capture();
  };

  const capture = async () => {
    try {
      const deadline = Date.now() + IMAGE_TIMEOUT_MS;

      while (pendingImages.size) {
        if (Date.now() >= deadline) {
          console.warn('Post screenshot images timed out, capturing anyway');
          break;
        }

        await new Promise(requestAnimationFrame);
      }

      request.resolve(
        await capturePostScreenshot(
          cardRef,
          `harbor-post-${shortenIdentityId(post.identity)}-${post.sequence}`,
          cardSize.current,
        ),
      );
    } catch (err: unknown) {
      request.reject(err);
    } finally {
      finishPostScreenshot();
    }
  };

  return (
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
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    // Hidden behind the screens, not off-screen: lazy images (the avatar)
    // only load inside the viewport
    card: [
      Atoms.absolute,
      theme.atoms.box.primary.bg,
      { left: 0, top: 0, zIndex: -1, width: CARD_WIDTH },
    ],
  }),
);
