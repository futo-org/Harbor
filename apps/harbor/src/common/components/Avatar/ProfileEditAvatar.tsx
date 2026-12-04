import { type ComponentProps, useMemo } from 'react';
import { useProfile } from '@/src/features/profile/hooks/useProfile';
import { usePolycentric } from '../../lib/polycentric-hooks/context';
import {
  identiconUrl,
  pickImageVariant,
} from '../../lib/polycentric-hooks/helpers';
import { blobUrls } from '../../lib/polycentric-hooks/media';
import { useAvatarSizeRequest } from './Avatar';
import AvatarEdit from './AvatarEdit';

type ProfileEditAvatarProps = {
  identityKey: string;
} & Omit<ComponentProps<typeof AvatarEdit>, 'defaultUri'>;

/**
 * Edit-mode counterpart to {@link ProfileAvatar}: seeds the image picker with
 * the identity's current avatar (best-fitting variant from the profile's
 * `avatar` ImageSet, falling back to a Dicebear identicon) before the user
 * chooses a replacement.
 */
export function ProfileEditAvatar({
  identityKey,
  size = 'md',
  ...rest
}: ProfileEditAvatarProps) {
  const profile = useProfile(identityKey);
  const polycentric = usePolycentric();
  const { minPixels } = useAvatarSizeRequest(size);

  const uri = useMemo(() => {
    const variant = pickImageVariant(profile.avatar, minPixels);
    if (variant?.blob?.digest) {
      const url = blobUrls(polycentric, variant.blob.digest)[0];
      if (url) return url;
    }

    // Leave size as default for identicons, so that we don't
    // spam requests as the user zooms in/out.
    return identiconUrl(identityKey);
  }, [profile.avatar, polycentric, identityKey, minPixels]);

  return <AvatarEdit {...rest} size={size} defaultUri={uri} />;
}
