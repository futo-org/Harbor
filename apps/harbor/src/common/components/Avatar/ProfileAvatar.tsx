import { Link } from 'expo-router';
import type { ComponentProps } from 'react';
import { View } from 'react-native';
import Icon from '@/src/common/components/Icon';
import { Routes } from '@/src/common/constants/routes';
import { Atoms } from '@/src/common/theme/tokens';
import { FollowingBadge } from '@/src/features/follow/FollowingBadge';
import { Avatar, resolveAvatarSize } from './Avatar';
import { useProfileAvatarSource } from './useProfileAvatarSource';

type ProfileAvatarProps = {
  identityKey: string;
  /** Links the avatar to the profile. */
  linkToProfile?: boolean;
} & Omit<ComponentProps<typeof Avatar>, 'source' | 'href' | 'role'>;

/**
 * Following badge diameter for an avatar of `size` logical pixels. Capped so
 * the glyph matches a small button's 16px icon on large avatars.
 */
function badgeSize(size: number) {
  return Math.min(24, Math.max(12, Math.round(size * 0.4)));
}

/**
 * Avatar bound to a Polycentric identity. Shows the following badge on the
 * bottom-right corner.
 */
export function ProfileAvatar({
  identityKey,
  size = 'md',
  linkToProfile = false,
  ...rest
}: ProfileAvatarProps) {
  const { source, onError, isLastUri, obscured } = useProfileAvatarSource(
    identityKey,
    size,
  );

  const pixels = resolveAvatarSize(size);
  const badge = badgeSize(pixels);
  // Centre the badge on the circle's rim at 45 degrees, where the rim sits
  // inside the square's corner by r * (1 - 1/sqrt 2).
  const overhang = Math.round(badge / 2 - (pixels / 2) * (1 - Math.SQRT1_2));

  const avatar = (
    <Avatar
      {...rest}
      size={size}
      source={source}
      // The identity, not the URL
      recyclingKey={identityKey}
      onError={onError}
      isLastSource={isLastUri}
    />
  );

  return (
    <View style={{ width: pixels, height: pixels }}>
      {linkToProfile ? (
        <Link href={Routes.tabs.profile(identityKey)} asChild>
          {avatar}
        </Link>
      ) : (
        avatar
      )}
      {obscured ? (
        <View
          pointerEvents="none"
          style={[
            Atoms.absolute,
            Atoms.inset_0,
            Atoms.align_center,
            Atoms.justify_center,
          ]}
        >
          <Icon
            name="infoOutline"
            color="muted"
            size={Math.round(pixels / 2)}
          />
        </View>
      ) : null}
      <FollowingBadge
        identity={identityKey}
        size={badge}
        style={{ position: 'absolute', right: -overhang, bottom: -overhang }}
      />
    </View>
  );
}
