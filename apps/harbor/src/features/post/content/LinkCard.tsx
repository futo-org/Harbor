import type { v2 } from '@polycentric/react-native-sdk';
import { memo } from 'react';
import { parseVideoLink } from '@/src/common/lib/video-links';
import { LinkPreviewCard } from './LinkPreviewCard';
import { VideoPreviewCard } from './VideoPreviewCard';

/**
 * Link preview dispatcher: recognized video links with a resolvable thumbnail
 * use `VideoPreviewCard`; everything else (including legacy video links with
 * no image) keeps the standard `LinkPreviewCard`.
 */
export const LinkCard = memo(function LinkCard({
  link,
  compact = false,
}: {
  link: v2.Link;
  compact?: boolean;
}) {
  const video = parseVideoLink(link.url);
  if (video && (link.image || video.thumbnailUrl)) {
    return <VideoPreviewCard link={link} compact={compact} />;
  }
  return <LinkPreviewCard link={link} compact={compact} />;
});
