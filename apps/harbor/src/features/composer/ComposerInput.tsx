import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { Text } from '@/src/common/components/primitives/Text';
import { openCompose } from '@/src/common/constants/routes';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useWebHover } from '@/src/common/lib/useWebHover';
import { Atoms } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import Icon from '@/src/common/components/Icon';
import { Pressable } from 'react-native';

interface ComposerInputProps {
  /** When set, opens the composer pre-filled to reply to this post. */
  replyTo?: PostData['id'];
  /** Takes over from opening the compose route. */
  onCompose?: (options: { attachImage?: boolean }) => void;
}

/**
 * A non-interactive placeholder that looks like a composer input. Tapping
 * anywhere on it opens the full compose modal.
 */
export function ComposerInput({
  replyTo,
  onCompose = (options) => openCompose({ ...options, replyTo }),
}: ComposerInputProps = {}) {
  const { identity: currentIdentity } = useCurrentIdentity();
  const { theme } = useTheme();
  const {
    hovered: attachHovered,
    onHoverIn: onAttachHoverIn,
    onHoverOut: onAttachHoverOut,
  } = useWebHover();

  if (!currentIdentity?.identityKey) return null;

  return (
    <Pressable
      accessibilityLabel="New post"
      onPress={() => onCompose({})}
      style={[
        Atoms.flex_row,
        Atoms.items_center,
        // Same as Post, so the avatar and text line up with the posts around it
        Atoms.gap_md,
        Atoms.px_md,
        Atoms.py_md,
        theme.atoms.box.primary.bg,
        theme.atoms.box.primary.border,
        Atoms.border_b,
      ]}
    >
      <ProfileAvatar identityKey={currentIdentity.identityKey} size="md" />
      <Text variant="body" color="muted" style={Atoms.flex_1}>
        {replyTo ? 'Post your reply' : "What's on your mind?"}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Attach image"
        onPress={(e) => {
          e.stopPropagation?.();
          onCompose({ attachImage: true });
        }}
        onHoverIn={onAttachHoverIn}
        onHoverOut={onAttachHoverOut}
        hitSlop={8}
        style={[
          Atoms.p_xs,
          Atoms.rounded_md,
          attachHovered && theme.atoms.box.raised.bg,
        ]}
      >
        <Icon name="image" size={22} color="secondary" />
      </Pressable>
    </Pressable>
  );
}
