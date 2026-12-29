import { useMemo } from 'react';
import { useFallbackUri } from '@/src/common/components/Image/useFallbackUri';
import { useProfile } from '@/src/features/profile/hooks/useProfile';
import { useProfileModeration } from '@/src/features/profile/hooks/useProfileModeration';
import { usePolycentric } from '../../lib/polycentric-hooks/context';
import {
  identiconUrl,
  pickImageVariant,
} from '../../lib/polycentric-hooks/helpers';
import { blobUrls } from '../../lib/polycentric-hooks/media';
import { type AvatarSizePreset, useAvatarSizeRequest } from './Avatar';

/**
 * The image of a Polycentric identity's avatar. Picks the best-fitting variant
 * from the profile's `avatar` ImageSet, trying each server in turn and
 * falling back to a Dicebear identicon if none serve it.
 */
export function useProfileAvatarSource(
  identityKey: string,
  size: AvatarSizePreset | number,
) {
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

  return {
    // A warned profile shows no image, not a blur.
    source: uri && !obscured ? { uri } : undefined,
    onError: uri ? () => onError(uri) : undefined,
    isLastUri,
    obscured,
  };
}
