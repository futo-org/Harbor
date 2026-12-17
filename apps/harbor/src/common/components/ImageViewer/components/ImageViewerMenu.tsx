import * as Application from 'expo-application';
import * as MediaLibrary from 'expo-media-library';
import { shareAsync } from 'expo-sharing';
import { Linking, type StyleProp, type ViewStyle } from 'react-native';
import DropdownMenu from '@/src/common/components/DropdownMenu';
import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
import { toast } from '@/src/common/components/toast/useToast';
import { APP_NAME } from '@/src/common/constants/constants';
import { Spacing } from '@/src/common/theme/tokens';
import { isAndroid } from '@/src/common/util/platform';
import { downloadImageToCache } from '../downloadImageToCache';
import { GALLERY_APP_NAME, openGalleryApp } from '../openGalleryApp';
import type { ResolvedImageSource } from '../resolveImageSources';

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
      const { granted } = await MediaLibrary.requestPermissionsAsync(true);

      if (!granted) {
        toast.warning('Allow photo access in Settings', {
          onPress: () => void Linking.openSettings(),
        });

        return;
      }

      const file = await downloadImageToCache(source);

      if (isAndroid) {
        // Saves to Pictures/<app name>/. Without an album, Android saves to
        // DCIM/, which galleries list as "Camera"
        await MediaLibrary.Album.create(
          Application.applicationName ?? APP_NAME,
          [file.uri],
        );
      } else {
        // No album on iOS: adding to one needs full Photos access, so this
        // saves to the main library
        await MediaLibrary.Asset.create(file.uri);
      }

      toast.success(`Saved to ${GALLERY_APP_NAME}`, {
        onPress: () => void openGalleryApp(),
      });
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
