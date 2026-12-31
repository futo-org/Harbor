import type { v2 } from '@polycentric/react-native-sdk';
import {
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Linking,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { ExternalLinkPressable } from '@/src/common/components/ExternalLinkPressable';
import Icon from '@/src/common/components/Icon';
import { Image } from '@/src/common/components/Image/Image';
import { Text } from '@/src/common/components/primitives/Text';
import { useOnScreen } from '@/src/common/components/Video/hooks/useOnScreen';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { proxiedImageUrls } from '@/src/common/lib/polycentric-hooks/media';
import {
  parseVideoLink,
  type VideoLink,
  type VideoProvider,
} from '@/src/common/lib/video-links';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { urlHost } from '@/src/common/util/anywhere-url';
import { isAndroid, isWeb } from '@/src/common/util/platform';

/** Open-Graph standard image ratio (1200×630). */
const OG_ASPECT = 1.91;
/** Thumbnail width when `compact` places the image beside the text. */
export const COMPACT_IMAGE_WIDTH = 96;

const PLAY_BUTTON_SIZE = 56;
const YOUTUBE_EMBED_ORIGIN = 'https://www.youtube-nocookie.com';

const PROVIDER_NAMES: Record<VideoProvider, string> = {
  youtube: 'YouTube',
  rumble: 'Rumble',
};

/**
 * Transform link into app deep links for videos, in order of Grayjay, then
 * YouTube/Rumble (and falls back to browser).
 */
function appUrls(video: VideoLink): string[] {
  const urls = [`grayjay://video/${video.watchUrl}`];
  if (video.provider === 'youtube') {
    urls.push(
      isAndroid ? `vnd.youtube:${video.id}` : `youtube://watch?v=${video.id}`,
    );
  }
  return urls;
}

/**
 * Tries to open a video link first in Grayjay, then YouTube/Rumble app, then browser.
 */
async function openVideoExternally(video: VideoLink): Promise<void> {
  for (const url of appUrls(video)) {
    try {
      // Rejects when no app handles the given URL.
      await Linking.openURL(url);
      return;
    } catch {}
  }
  await Linking.openURL(video.watchUrl).catch(() => {});
}

/**
 * Previews a link's image and metadata, with a play/open overlay for videos.
 * Compact puts ordinary link thumbnails beside the text; videos stay full-width.
 */
export const LinkCard = memo(function LinkCard({
  link,
  compact = false,
}: {
  link: v2.Link;
  compact?: boolean;
}) {
  const { theme } = useTheme();
  const polycentric = usePolycentric();
  const parsedVideo = useMemo(() => parseVideoLink(link.url), [link.url]);
  const video =
    parsedVideo && (link.image || parsedVideo.thumbnailUrl)
      ? parsedVideo
      : null;
  const compactLayout = compact && !video;
  const imageUrl = link.image || video?.thumbnailUrl;

  // Load the thumbnail through the server image proxy rather
  // than hotlinking the third-party host directly.
  const imageUris = useMemo(
    () => (imageUrl ? proxiedImageUrls(polycentric, imageUrl) : []),
    [polycentric, imageUrl],
  );

  const host = urlHost(link.url) ?? link.url;

  const image =
    imageUris.length > 0 ? (
      <Image
        testID={video ? 'videoPreviewImage' : 'linkPreviewImage'}
        uris={imageUris}
        contentFit="cover"
        style={
          video
            ? StyleSheet.absoluteFill
            : compactLayout
              ? [
                  Atoms.self_stretch,
                  theme.atoms.box.raised.bg,
                  { width: COMPACT_IMAGE_WIDTH },
                ]
              : [
                  Atoms.w_full,
                  theme.atoms.box.raised.bg,
                  { aspectRatio: OG_ASPECT },
                ]
        }
      />
    ) : null;

  const text = (
    <View style={[Atoms.p_md, compactLayout && Atoms.flex_1]}>
      <Text variant="small" color="muted">
        {host}
      </Text>
      {link.title ? (
        <Text fontWeight="bold" numberOfLines={2} style={Atoms.mt_xs}>
          {link.title}
        </Text>
      ) : null}
      {link.description ? (
        <Text color="muted" numberOfLines={2} style={Atoms.mt_xs}>
          {link.description}
        </Text>
      ) : null}
    </View>
  );

  const cardStyle = [
    Atoms.rounded_md,
    Atoms.mt_md,
    Atoms.overflow_hidden,
    compactLayout && Atoms.flex_row,
    theme.atoms.outline,
    Atoms.border,
  ];

  if (video) {
    return (
      <View style={cardStyle}>
        <VideoPreviewMedia
          key={link.url}
          video={video}
          url={link.url}
          image={image}
        />
        <ExternalLinkPressable
          url={link.url}
          style={({ pressed }) => [pressed && Atoms.faded_subtle]}
        >
          {text}
        </ExternalLinkPressable>
      </View>
    );
  }

  return (
    <ExternalLinkPressable
      url={link.url}
      style={({ pressed }) => [cardStyle, pressed && Atoms.faded_subtle]}
    >
      {compactLayout ? (
        <>
          {text}
          {image}
        </>
      ) : (
        <>
          {image}
          {text}
        </>
      )}
    </ExternalLinkPressable>
  );
});

function VideoPreviewMedia({
  video,
  url,
  image,
}: {
  video: VideoLink;
  url: string;
  image: ReactNode;
}) {
  const { theme } = useTheme();
  const [playing, setPlaying] = useState(false);
  const mediaRef = useRef<ViewInstance>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const onScreen = useOnScreen(mediaRef);
  const seenOnScreen = useRef(false);
  const { embedUrl } = video;

  // YouTube auto-pause: enable the iframe API and send pause commands.
  const iframeUrl = useMemo(() => {
    if (!isWeb || !playing || !embedUrl) return undefined;
    const src = new URL(embedUrl);
    src.searchParams.set('autoplay', video.provider === 'youtube' ? '1' : '2');
    if (video.provider === 'youtube') {
      src.searchParams.set('enablejsapi', '1');
      src.searchParams.set('origin', window.location.origin);
    }
    return src.href;
  }, [playing, embedUrl, video.provider]);

  const pauseYouTube = useCallback(() => {
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
      YOUTUBE_EMBED_ORIGIN,
    );
  }, []);

  useEffect(() => {
    if (onScreen) seenOnScreen.current = true;
    if (!isWeb || !playing || onScreen) return;
    if (video.provider === 'youtube') {
      pauseYouTube();
    } else if (seenOnScreen.current) {
      // Rumble's iframe has no pause API. Unload it and restore the thumbnail.
      setPlaying(false);
    }
  }, [onScreen, playing, video.provider, pauseYouTube]);

  const providerName = PROVIDER_NAMES[video.provider];
  const style = [
    Atoms.w_full,
    theme.atoms.box.raised.bg,
    { aspectRatio: video.aspectRatio },
  ];

  return (
    <View ref={mediaRef} testID="videoPreviewMedia" style={style}>
      {isWeb && playing && iframeUrl ? (
        <iframe
          ref={iframeRef}
          title={`${providerName} video player`}
          src={iframeUrl}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          style={{
            ...Atoms.absolute,
            ...Atoms.inset_0,
            ...Atoms.w_full,
            ...Atoms.h_full,
            ...Atoms.border_0,
          }}
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isWeb && embedUrl
              ? `Play ${providerName} video`
              : `Open ${providerName} video`
          }
          onPress={(event) => {
            event.stopPropagation();
            if (isWeb && embedUrl) {
              setPlaying(true);
            } else if (isWeb) {
              // Watch-page Rumble IDs cannot be used as iframe IDs.
              void Linking.openURL(url).catch(() => {});
            } else {
              void openVideoExternally(video);
            }
          }}
          style={Atoms.flex_1}
        >
          {image}
          <View
            pointerEvents="none"
            style={[
              Atoms.absolute,
              Atoms.inset_0,
              Atoms.items_center,
              Atoms.justify_center,
            ]}
          >
            <View
              testID="videoPreviewPlayIcon"
              style={[
                Atoms.items_center,
                Atoms.justify_center,
                Atoms.rounded_full,
                theme.atoms.media_control.bg,
                { width: PLAY_BUTTON_SIZE, height: PLAY_BUTTON_SIZE },
              ]}
            >
              {isWeb && embedUrl ? (
                <Icon name="play" size={28} color="light" style={Atoms.ml_xs} />
              ) : (
                <Icon name="openExternal" size={26} color="light" />
              )}
            </View>
          </View>
        </Pressable>
      )}
    </View>
  );
}
