import type { v2 } from '@polycentric/react-native-sdk';

/**
 * Media to display for a post: an image set each, plus the video to play in
 * its place for animated images and videos.
 */
export function postMedia(post: v2.Post): {
  images: v2.ImageSet[];
  videos: (v2.Video | undefined)[];
} {
  // Posts from before `media` only have images.
  if (post.media.length === 0) return { images: post.images, videos: [] };

  const images: v2.ImageSet[] = [];
  const videos: (v2.Video | undefined)[] = [];

  for (const { media } of post.media) {
    switch (media.oneofKind) {
      case 'imageSet':
        images.push(media.imageSet);
        videos.push(undefined);
        break;
      case 'animatedImageSet': {
        const variants = media.animatedImageSet.images;
        images.push({ images: variants.flatMap(({ image }) => image ?? []) });
        videos.push(variants.find((v) => v.transcoded)?.transcoded);
        break;
      }
      case 'videoSet': {
        const video = media.videoSet.videos[0];
        images.push(video?.thumbnails ?? { images: [] });
        videos.push(video);
        break;
      }
    }
  }
  return { images, videos };
}
