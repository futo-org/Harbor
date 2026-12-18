import { useMemo, useState } from 'react';
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { Image } from '@/src/common/components/Image/Image';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { pickImageVariant } from '@/src/common/lib/polycentric-hooks/helpers';
import { blobUrls } from '@/src/common/lib/polycentric-hooks/media';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { useProfile } from './hooks/useProfile';
import type { BannerDraft } from './hooks/useProfileEdit';
import { useProfileModeration } from './hooks/useProfileModeration';

// Of the whole banner, including the part it draws under the status bar on native
export const BANNER_ASPECT_RATIO = 2.5;
export const WEB_BANNER_MAX_HEIGHT = 200;
// Room below the status bar for the back button to stay clear of the avatar. Measured from the inset rather than a fixed height,
// so the banner only grows where the inset is tall and stays as close to the 2.5:1 aspect ratio as it can
export const BANNER_MIN_HEIGHT_BELOW_INSET = 116;

export function ProfileBanner({
  identityKey,
  draft,
  onPress,
  style,
}: {
  identityKey: string | null;
  draft?: BannerDraft;
  /** Only fires when there is an image to show. */
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const polycentric = usePolycentric();
  const { scale } = useWindowDimensions();
  const profile = useProfile(identityKey);
  const { obscured } = useProfileModeration(identityKey);
  const [width, setWidth] = useState(0);

  const uris = useMemo(() => {
    if (draft?.kind === 'picked') return [draft.uri];

    if (draft?.kind === 'removed' || obscured) return [];

    // No width yet: wait for layout rather than fetch a variant that may be too small
    if (width === 0) return [];

    const digest = pickImageVariant(profile.banner, width * scale)?.blob
      ?.digest;

    return digest ? blobUrls(polycentric, digest) : [];
  }, [draft, obscured, width, scale, profile.banner, polycentric]);

  const pressable = !!onPress && uris.length > 0;

  return (
    <Pressable
      accessibilityRole={pressable ? 'button' : undefined}
      accessibilityLabel={pressable ? 'View banner' : undefined}
      disabled={!pressable}
      onPress={onPress}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[Atoms.overflow_hidden, theme.atoms.box.secondary.bg, style]}
    >
      {uris.length > 0 ? (
        <Image
          uris={uris}
          contentFit="cover"
          transition={150}
          preferHighDynamicRange
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </Pressable>
  );
}
