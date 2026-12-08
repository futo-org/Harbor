import * as Haptics from 'expo-haptics';
import { Linking, Pressable, type PressableProps } from 'react-native';
import { useCopyToClipboard } from '@/src/common/lib/useCopyToClipboard';
import { nativeShareUrl } from '@/src/common/util/nativeShareUrl';
import { isAndroid, isWeb } from '@/src/common/util/platform';
import { useActionMenuSheetStore } from './ActionMenu/ActionMenuSheet';

// TODO: switch the remaining external links to ExternalLink:
// - src/features/anywhere/AnywhereRow.tsx (thumbnail)
// - src/features/post/PostText.tsx (link segments, inline in Text)
// - src/features/verifications/claims/ClaimViewScreen.tsx (URL field values, inline in Text)
// - src/features/settings/SettingsScreen.tsx (Content policy row)
// - src/features/profile/EditProfileScreen.tsx (alias setup guide link)
/** Opens `url` in a new tab on web; on native, long press shows open/copy/share. */
export function ExternalLink({
  url,
  ...pressableProps
}: Pick<PressableProps, 'children' | 'style'> & { url: string }) {
  const openActionMenuSheet = useActionMenuSheetStore((s) => s.openFor);
  const { copyToClipboard } = useCopyToClipboard({ showToast: true });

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
    <Pressable
      {...pressableProps}
      accessibilityRole="link"
      onPress={(e) => {
        e.stopPropagation?.();
        openUrl(url);
      }}
      onLongPress={() => {
        playLongPressHaptic();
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
      }}
    />
  );
}

function openUrl(url: string) {
  void Linking.openURL(url).catch(() => {});
}

function playLongPressHaptic() {
  if (isAndroid) {
    void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Long_Press);
  } else {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }
}
