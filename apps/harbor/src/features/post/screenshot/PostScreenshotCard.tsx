import type { Ref } from 'react';
import {
  type LayoutChangeEvent,
  type StyleProp,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { ScreenshotContext } from '@/src/common/lib/ScreenshotContext';
import { useTheme } from '@/src/common/theme/provider';
import { Post } from '../Post';

const CARD_WIDTH = 500;

export function PostScreenshotCard({
  post,
  pendingImages,
  ref,
  onLayout,
  style,
}: {
  post: PostData;
  pendingImages: Set<string>;
  ref?: Ref<ViewInstance>;
  onLayout?: (event: LayoutChangeEvent) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();

  return (
    <View
      ref={ref}
      collapsable={false}
      onLayout={onLayout}
      style={[theme.atoms.box.primary.bg, { width: CARD_WIDTH }, style]}
    >
      <ScreenshotContext value={pendingImages}>
        <Post post={post} compactLinkPreview />
      </ScreenshotContext>
    </View>
  );
}
