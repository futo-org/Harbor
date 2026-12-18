import * as faYoutube from '@fortawesome/free-brands-svg-icons/faYoutube';
import type { v2 } from '@polycentric/react-native-sdk';
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ExternalLinkPressable } from '@/src/common/components/ExternalLinkPressable';
import Icon from '@/src/common/components/Icon';
import { Image } from '@/src/common/components/Image/Image';
import { Text } from '@/src/common/components/primitives/Text';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { proxiedImageUrls } from '@/src/common/lib/polycentric-hooks/media';
import {
  parseVideoLink,
  type VideoProvider,
} from '@/src/common/lib/video-links';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { urlHost } from '@/src/common/util/anywhere-url';

const PROVIDER_NAMES: Record<VideoProvider, string> = {
  youtube: 'YouTube',
  rumble: 'Rumble',
};

function ProviderBadge({ provider }: { provider: VideoProvider }) {
  const { theme } = useTheme();
  return (
    <View
      testID="videoPreviewProviderBadge"
      style={[
        Atoms.absolute,
        Atoms.items_center,
        Atoms.justify_center,
        Atoms.rounded_sm,
        theme.atoms.media_control.bg,
        {
          top: 8,
          right: 8,
          minWidth: 24,
          height: 24,
          paddingHorizontal: provider === 'rumble' ? 6 : 0,
        },
      ]}
    >
      {provider === 'youtube' ? (
        <Svg
          width={(18 * faYoutube.width) / faYoutube.height}
          height={18}
          viewBox={`0 0 ${faYoutube.width} ${faYoutube.height}`}
        >
          <Path d={faYoutube.svgPathData} fill={theme.colors.light} />
        </Svg>
      ) : (
        <Text variant="small" color="light">
          Rumble
        </Text>
      )}
    </View>
  );
}

/**
 * Video link preview: a 16:9 thumbnail with a play affordance, plus the same
 * host/title/description text as `LinkPreviewCard`. The media stays full-width
 * in compact contexts so the reserved player area remains usable.
 *
 * The text block remains an external link; the media is its own button so a
 * future embedded player is not nested inside an anchor.
 */
export const VideoPreviewCard = memo(function VideoPreviewCard({
  link,
}: {
  link: v2.Link;
  compact?: boolean;
}) {
  const { theme } = useTheme();
  const polycentric = usePolycentric();
  const video = useMemo(() => parseVideoLink(link.url), [link.url]);
  const imageUrl = link.image || video?.thumbnailUrl;
  const imageUris = useMemo(
    () => (imageUrl ? proxiedImageUrls(polycentric, imageUrl) : []),
    [polycentric, imageUrl],
  );

  if (!video) return null;

  const providerName = PROVIDER_NAMES[video.provider];
  const host = urlHost(link.url) ?? link.url;

  return (
    <View
      style={[
        Atoms.rounded_md,
        Atoms.mt_md,
        Atoms.overflow_hidden,
        theme.atoms.outline,
        Atoms.border,
      ]}
    >
      <Pressable
        testID="videoPreviewMedia"
        accessibilityRole="button"
        accessibilityLabel={`Play ${providerName} video`}
        onPress={(event) => event.stopPropagation()}
        style={[
          Atoms.w_full,
          theme.atoms.box.raised.bg,
          { aspectRatio: video.aspectRatio },
        ]}
      >
        {imageUris.length > 0 ? (
          <Image
            testID="videoPreviewImage"
            uris={imageUris}
            contentFit="cover"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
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
              { width: 56, height: 56 },
            ]}
          >
            <Icon
              name="play"
              size={28}
              color="light"
              style={{ marginLeft: 3 }}
            />
          </View>
        </View>
        <ProviderBadge provider={video.provider} />
      </Pressable>

      <ExternalLinkPressable
        url={link.url}
        style={({ pressed }) => [pressed && Atoms.faded_subtle]}
      >
        <View style={Atoms.p_md}>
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
      </ExternalLinkPressable>
    </View>
  );
});
