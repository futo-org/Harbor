import { parseVideoLink } from '@/src/common/lib/video-links';

const RUMBLE_OEMBED = 'https://rumble.com/api/Media/oembed.json';

async function rumbleImage(url: string): Promise<string | undefined> {
  try {
    const response = await fetch(
      `${RUMBLE_OEMBED}?url=${encodeURIComponent(new URL(url).href)}`,
    );
    if (!response.ok) return undefined;
    const { thumbnail_url: image } = await response.json();
    return typeof image === 'string' && image ? image : undefined;
  } catch {
    return undefined;
  }
}

/** An image for a page whose link preview came without one. */
export async function fallbackImage(url: string): Promise<string | undefined> {
  const video = parseVideoLink(url);
  if (!video) return undefined;
  if (video.provider === 'youtube') return video.thumbnailUrl;
  return rumbleImage(url);
}
