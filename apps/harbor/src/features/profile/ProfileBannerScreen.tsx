import { FetchMode } from '@polycentric/react-native-sdk';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { ImageViewerScreen } from '@/src/common/components/ImageViewer/ImageViewerScreen';
import { Routes } from '@/src/common/constants/routes';
import { openWithReturn } from '@/src/common/lib/navigation/openWithReturn';
import { isIdentityKey } from '@/src/common/util/isIdentityKey';
import { useProfile } from './hooks/useProfile';

export default function ProfileBannerScreen() {
  const { identityId } = useLocalSearchParams<{ identityId: string }>();
  const profile = useProfile(identityId, { fetchMode: FetchMode.Default });

  const profileRoute = Routes.tabs.profile(identityId);

  // Back to the profile when it has no banner, e.g. from a stale link
  if (!isIdentityKey(identityId) || (!profile.isLoading && !profile.banner)) {
    return <Redirect href={profileRoute} />;
  }

  return (
    <ImageViewerScreen
      images={profile.banner ? [profile.banner] : []}
      fallbackHref={profileRoute}
    />
  );
}

export function openProfileBanner(identityKey: string) {
  openWithReturn(Routes.tabs.profileBanner(identityKey));
}
