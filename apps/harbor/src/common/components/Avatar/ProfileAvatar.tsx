import { Link } from 'expo-router';
import { type ComponentProps, useMemo } from 'react';
import { View } from 'react-native';
import Icon from '@/src/common/components/Icon';
import { useFallbackUri } from '@/src/common/components/Image/useFallbackUri';
import { Routes } from '@/src/common/constants/routes';
import { Atoms } from '@/src/common/theme/tokens';
import { FollowingBadge } from '@/src/features/follow/FollowingBadge';
import { useProfile } from '@/src/features/profile/hooks/useProfile';
import { useProfileModeration } from '@/src/features/profile/hooks/useProfileModeration';
import { usePolycentric } from '../../lib/polycentric-hooks/context';
import {
  identiconUrl,
  pickImageVariant,
} from '../../lib/polycentric-hooks/helpers';
import { blobUrls } from '../../lib/polycentric-hooks/media';
import { Avatar, resolveAvatarSize, useAvatarSizeRequest } from './Avatar';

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
 * Avatar bound to a Polycentric identity. Picks the best-fitting variant
 * from the profile's `avatar` ImageSet, trying each server in turn and
 * falling back to a Dicebear identicon if none serve it. Shows the
 * following badge on the bottom-right corner.
 */
export function ProfileAvatar({
  identityKey,
  size = 'md',
  linkToProfile = false,
  ...rest
}: ProfileAvatarProps) {
  const profile = useProfile(identityKey);
  const { obscured } = useProfileModeration(identityKey);
  const polycentric = usePolycentric();
  const { minPixels } = useAvatarSizeRequest(size, 0.1);

  const candidates = useMemo(() => {
    const variant = pickImageVariant(profile.avatar, minPixels);
    const blobUris = variant?.blob?.digest
      ? blobUrls(polycentric, variant.blob.digest)
      : [];
    // Until the profile has resolved we don't know whether an avatar
    // exists, so render the empty circle
    if (blobUris.length === 0 && profile.isLoading) return [];

    // Leave size as default for identicons, so that we don't
    // spam requests as the user zooms in/out.
    return [...blobUris, identiconUrl(identityKey)];
  }, [profile.avatar, profile.isLoading, polycentric, identityKey, minPixels]);

  const { uri, isLastUri, onError } = useFallbackUri(candidates);

  const pixels = resolveAvatarSize(size);
  const badge = badgeSize(pixels);
  // Centre the badge on the circle's rim at 45 degrees, where the rim sits
  // inside the square's corner by r * (1 - 1/sqrt 2).
  const overhang = Math.round(badge / 2 - (pixels / 2) * (1 - Math.SQRT1_2));

  const avatar = (
    <Avatar
      {...rest}
      size={size}
      // A warned profile shows the empty circle, not a blur.
      source={uri && !obscured ? { uri } : undefined}
      // The identity, not the URL
      recyclingKey={identityKey}
      onError={uri ? () => onError(uri) : undefined}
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
