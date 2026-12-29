import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useProfileAvatarSource } from '@/src/common/components/Avatar/useProfileAvatarSource';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, BorderRadius, typography } from '@/src/common/theme/tokens';

/** Width of the avatar, in logical pixels. */
const WIDTH = 160;

/**
 * Height of the strip of the avatar that shows. It ends just below the line
 * with the author's name, having faded out by the post's text.
 */
const HEIGHT = 48;

/** Height of the "reposted" line, which pushes the author's name down. */
const REPOST_LINE_HEIGHT = typography.lineHeight.xs;

/**
 * The middle of the author's avatar behind the right of a post's header, faded
 * so the text over it stays readable and blending into the page at its left and
 * bottom edges.
 */
export function PostAvatarBackdrop({
  identityKey,
  isRepost,
  pressed,
}: {
  identityKey: string;
  /** The header has a "reposted" line above the author's name. */
  isRepost: boolean;
  /** The post shows its press highlight, which the avatar then blends into. */
  pressed: boolean;
}) {
  const { theme } = useTheme();
  const { source, onError } = useProfileAvatarSource(identityKey, WIDTH);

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
          width: WIDTH,
          height: isRepost ? HEIGHT + REPOST_LINE_HEIGHT : HEIGHT,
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
