export type VideoProvider = 'youtube' | 'rumble';

export type VideoLink = {
  provider: VideoProvider;
  id: string;
  watchUrl: string;
  /**
   * Rumble watch IDs differ from their embedded player IDs, so we cannot
   * produce a Rumble embed URL unless the post links to an embed URL.
   */
  embedUrl?: string;
  thumbnailUrl?: string;
  /** 16:9 player area, reserved before playback. */
  aspectRatio: number;
};

const VIDEO_ASPECT = 16 / 9;
const YOUTUBE_ID = /^[\w-]+$/;
const RUMBLE_ID = /^v[\w]+$/;

function youtubeVideoId(url: URL): string | undefined {
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') {
    return url.pathname.match(/^\/([^/]+)/)?.[1];
  }
  if (host !== 'youtube.com') return undefined;
  if (url.pathname === '/watch' || url.pathname === '/watch/') {
    return url.searchParams.get('v') ?? undefined;
  }
  return url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1];
}

function parseYouTube(url: URL): VideoLink | null {
  const id = youtubeVideoId(url);
  if (!id || !YOUTUBE_ID.test(id)) return null;
  return {
    provider: 'youtube',
    id,
    watchUrl: `https://www.youtube.com/watch?v=${id}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    aspectRatio: VIDEO_ASPECT,
  };
}

function rumbleVideo(
  url: URL,
): { id: string; watchUrl: string; embedUrl?: string } | null {
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  if (host !== 'rumble.com') return null;
  const { pathname } = url;
  const watch = pathname.match(/^\/(v[\w]+)(?:-[^/]*)?\.html$/);
  if (watch) {
    return {
      id: watch[1],
      watchUrl: `https://rumble.com${pathname}`,
    };
  }
  const embed = pathname.match(/^\/embed\/(?:u[a-z0-9]+\.)?(v[a-z0-9]+)\/?$/i);
  if (embed) {
    const embedUrl = `https://rumble.com${pathname.replace(/\/?$/, '/')}`;
    return {
      id: embed[1],
      watchUrl: embedUrl,
      embedUrl,
    };
  }
  return null;
}

function parseRumble(url: URL): VideoLink | null {
  const video = rumbleVideo(url);
  if (!video || !RUMBLE_ID.test(video.id)) return null;
  return {
    provider: 'rumble',
    id: video.id,
    watchUrl: video.watchUrl,
    embedUrl: video.embedUrl,
    aspectRatio: VIDEO_ASPECT,
  };
}

/**
 * Normalize a YouTube/Rumble URL into a `VideoLink` object, for previews
 * and embeds. Non-video URLs return null.
 */
export function parseVideoLink(url: string): VideoLink | null {
  if (!URL.canParse(url)) return null;
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  return parseYouTube(parsed) ?? parseRumble(parsed);
}
