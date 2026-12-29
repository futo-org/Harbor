import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useProfileAvatarSource } from '@/src/common/components/Avatar/useProfileAvatarSource';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, BorderRadius } from '@/src/common/theme/tokens';

/** Largest width and height of the avatar, in logical pixels. */
const MAX_SIZE = 160;

/**
 * The author's avatar behind the top right of a post, faded so the text over it
 * stays readable and blending into the page at its left and bottom edges. A
 * post shorter than the avatar shows only the top of it.
 */
export function PostAvatarBackdrop({
  identityKey,
  pressed,
}: {
  identityKey: string;
  /** The post shows its press highlight, which the avatar then blends into. */
  pressed: boolean;
}) {
  const { theme } = useTheme();
  const { source, onError } = useProfileAvatarSource(identityKey, MAX_SIZE);

  if (!source) return null;

  return (
    <View
      testID="postAvatarBackdrop"
      pointerEvents="none"
      aria-hidden
      style={[
        Atoms.absolute,
        Atoms.overflow_hidden,
        {
          top: 0,
          right: 0,
          width: MAX_SIZE,
          height: '100%',
          maxHeight: MAX_SIZE,
          // Only the corner it shares with the post: the image would show
          // through as a faint outline on the faded ones.
          borderTopRightRadius: BorderRadius.lg,
        },
      ]}
    >
      <Image
        cachePolicy="memory-disk"
        transition={150}
        source={source}
        // The identity, not the URL
        recyclingKey={identityKey}
        onError={onError}
        contentFit="cover"
        contentPosition="top"
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          pressed
            ? theme.atoms.avatar_fade.bg_hover
            : theme.atoms.avatar_fade.bg,
        ]}
      />
    </View>
  );
}
