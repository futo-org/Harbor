import FollowListScreen from '@/src/features/follow/FollowListScreen';
import { profileFollowingMetadata } from '@/src/features/profile/head/metadata.server';

export default function FollowingRoute() {
  return <FollowListScreen mode="following" />;
}

export const generateMetadata = profileFollowingMetadata;
