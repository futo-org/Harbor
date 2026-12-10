import type { StyleProp, ViewStyle } from 'react-native';
import DropdownMenu from '@/src/common/components/DropdownMenu';
import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
import { Spacing } from '@/src/common/theme/tokens';
import type { ResolvedImageSource } from '../resolveImageSources';
import { saveImage } from '../saveImage';
import { shareImage } from '../shareImage';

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
        <DropdownMenu.Item onPress={() => void shareImage(source)}>
          <Icon name="share" color="muted" size={16} />
          <Text fontWeight="bold">Share image</Text>
        </DropdownMenu.Item>
        <DropdownMenu.Item onPress={() => void saveImage(source)}>
          <Icon name="download" color="muted" size={16} />
          <Text fontWeight="bold">Save image</Text>
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}
