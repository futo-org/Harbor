import type { v2 } from '@polycentric/react-native-sdk';
import { memo, useMemo, useState } from 'react';
import { PixelRatio, View } from 'react-native';
import { ExternalLinkPressable } from '@/src/common/components/ExternalLinkPressable';
import { Image } from '@/src/common/components/Image/Image';
import { Text } from '@/src/common/components/primitives/Text';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { pickImageVariant } from '@/src/common/lib/polycentric-hooks/helpers';
import {
  blobUrls,
  proxiedImageUrls,
} from '@/src/common/lib/polycentric-hooks/media';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { urlHost } from '@/src/common/util/anywhere-url';

/** Open-Graph standard image ratio (1200×630). */
const OG_ASPECT = 1.91;
/** Thumbnail width when `compact` places the image beside the text. */
export const COMPACT_IMAGE_WIDTH = 96;
/** Estimated width of the full-width image, used to pick its variant. */
const FULL_IMAGE_WIDTH = 360;

/**
 * Open-Graph style preview card for a `Link` attached to a post, linking to
 * its URL.
 *
 * Metadata fields are best-effort — proto3 leaves unset strings empty, so each
 * is rendered only when present.
 *
 * With `compact`, the image is a fixed-width thumbnail on the right of the
 * text instead of a full-width banner above it.
 */
export const LinkPreviewCard = memo(function LinkPreviewCard({
  link,
  compact = false,
}: {
  link: v2.Link;
  compact?: boolean;
}) {
  const { theme } = useTheme();
  const polycentric = usePolycentric();

  const imageUris = useMemo(() => {
    const digest = pickImageVariant(
      link.thumbnails,
      PixelRatio.getPixelSizeForLayoutSize(
        compact ? COMPACT_IMAGE_WIDTH : FULL_IMAGE_WIDTH,
      ),
    )?.blob?.digest;

    return [
      ...(digest ? blobUrls(polycentric, digest) : []),
      // Load the original through the server image proxy rather
      // than hotlinking the third-party host directly.
      ...(link.image ? proxiedImageUrls(polycentric, link.image) : []),
    ];
  }, [polycentric, link.thumbnails, link.image, compact]);

  // Which URLs failed, not just that they did, so that a recycled card or a
  // thumbnail arriving in the composer gets a new attempt.
  const imageUrisKey = imageUris.join('\n');
  const [failedImageUrisKey, setFailedImageUrisKey] = useState<string>();

  const host = urlHost(link.url) ?? link.url;

  const image =
    imageUris.length > 0 && imageUrisKey !== failedImageUrisKey ? (
      <Image
        testID="linkPreviewImage"
        uris={imageUris}
        // Keeps the original on screen while the thumbnail that replaces it
        // in the composer loads.
        recyclingKey={link.url}
        onAllUrisFailed={() => setFailedImageUrisKey(imageUrisKey)}
        contentFit="cover"
        style={
          compact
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
    <View style={[Atoms.p_md, compact && Atoms.flex_1]}>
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

  return (
    <ExternalLinkPressable
      url={link.url}
      style={({ pressed }) => [
        Atoms.rounded_md,
        Atoms.mt_md,
        Atoms.overflow_hidden,
        compact && Atoms.flex_row,
        theme.atoms.outline,
        Atoms.border,
        pressed && Atoms.faded_subtle,
      ]}
    >
      {compact ? (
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
