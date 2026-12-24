import ExploreScreen from '@/src/features/feed/ExploreScreen';
import { exploreMetadata } from '@/src/features/feed/head/metadata.server';

export default function FeedIndexRoute() {
  return <ExploreScreen />;
}

export const generateMetadata = exploreMetadata;
