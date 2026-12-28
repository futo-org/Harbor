import {
  type GestureResponderEvent,
  Linking,
  Pressable,
  type PressableProps,
} from 'react-native';
import { useCopyToClipboard } from '@/src/common/lib/useCopyToClipboard';
import { nativeShareUrl } from '@/src/common/util/nativeShareUrl';
import { isWeb } from '@/src/common/util/platform';
import { useActionMenuSheetStore } from './ActionMenu/ActionMenuSheet';
import { LongPressable } from './primitives/LongPressable';

/** Opens `url` in a new tab on web; on native, long press shows open/copy/share. */
export function ExternalLinkPressable({
  url,
  ...pressableProps
}: Pick<PressableProps, 'children' | 'style'> & { url: string }) {
  const pressHandlers = useExternalLinkPress(url);

  if (isWeb) {
    // The Pressable keeps the click from the card and lets the browser follow
    // the link.
    return (
      <Pressable
        {...pressableProps}
        href={url}
        hrefAttrs={{ target: '_blank' }}
      />
    );
  }

  return (
    <LongPressable
      {...pressableProps}
      accessibilityRole="link"
      {...pressHandlers}
    />
  );
}

/**
 * Native press handlers of an external link, for links that can't be an
 * ExternalLinkPressable, such as ones inline in a Text. Without a
 * LongPressable, the caller plays the long-press haptic itself.
 */
export function useExternalLinkPress(url: string) {
  const openActionMenuSheet = useActionMenuSheetStore((s) => s.openFor);
  const { copyToClipboard } = useCopyToClipboard({ showToast: true });

  return {
    onPress: (e: GestureResponderEvent) => {
      e.stopPropagation?.();
      openUrl(url);
    },
    onLongPress: () => {
      openActionMenuSheet([
        { label: 'Open link', icon: 'globe', onPress: () => openUrl(url) },
        {
          label: 'Copy link',
          icon: 'copy',
          onPress: () => copyToClipboard(url),
        },
        {
          label: 'Share link',
          icon: 'share',
          onPress: () => nativeShareUrl(url),
        },
      ]);
    },
  };
}

function openUrl(url: string) {
  void Linking.openURL(url).catch(() => {});
}
