import ExploreScreen from '@/src/features/feed/ExploreScreen';
import { explorePeopleMetadata } from '@/src/features/feed/head/metadata.server';

export default function ExplorePeopleRoute() {
  return <ExploreScreen tab="people" />;
}

export const generateMetadata = explorePeopleMetadata;
