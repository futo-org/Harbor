import FollowListScreen from '@/src/features/follow/FollowListScreen';
import { profileFollowersMetadata } from '@/src/features/profile/head/metadata.server';

export default function FollowersRoute() {
  return <FollowListScreen mode="followers" />;
}

export const generateMetadata = profileFollowersMetadata;
