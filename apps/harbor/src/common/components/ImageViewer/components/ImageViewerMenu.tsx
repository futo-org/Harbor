import { shareAsync } from 'expo-sharing';
import type { StyleProp, ViewStyle } from 'react-native';
import DropdownMenu from '@/src/common/components/DropdownMenu';
import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
import { toast } from '@/src/common/components/toast/useToast';
import { Spacing } from '@/src/common/theme/tokens';
import { downloadImageToCache } from '../downloadImageToCache';
import type { ResolvedImageSource } from '../resolveImageSources';
import { saveImageToPhotos } from '../saveImageToPhotos';

export function ImageViewerMenu({
  source,
  portalHost,
  style,
  triggerStyle,
}: {
  source: ResolvedImageSource;
  portalHost: string;
  style: StyleProp<ViewStyle>;
  triggerStyle: StyleProp<ViewStyle>;
}) {
  const onSharePress = async () => {
    try {
      const file = await downloadImageToCache(source);
      await shareAsync(file.uri);
    } catch (err: unknown) {
      console.warn('Failed to share the image:', err);
      toast.error("Couldn't share the image");
    }
  };

  const onSavePress = async () => {
    try {
      const file = await downloadImageToCache(source);

      await saveImageToPhotos(file.uri);
    } catch (err: unknown) {
      console.warn('Failed to save the image:', err);
      toast.error("Couldn't save the image");
    }
  };

  return (
    <DropdownMenu style={style}>
      <DropdownMenu.Trigger
        accessibilityLabel="Image options"
        hitSlop={12}
        style={triggerStyle}
      >
        <Icon name="more" size={24} color="light" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        align="end"
        sideOffset={Spacing.xs}
        portalHost={portalHost}
      >
        <DropdownMenu.Item onPress={onSharePress}>
          <Icon name="share" color="muted" size={16} />
          <Text fontWeight="bold">Share image</Text>
        </DropdownMenu.Item>
        <DropdownMenu.Item onPress={onSavePress}>
          <Icon name="download" color="muted" size={16} />
          <Text fontWeight="bold">Save image</Text>
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}
