import { type Href, Link, router } from 'expo-router';
import { memo, type ReactNode, useMemo, useState } from 'react';
import { useExternalLinkPress } from '@/src/common/components/ExternalLinkPressable';
import { Text } from '@/src/common/components/primitives/Text';
import { Routes } from '@/src/common/constants/routes';
import { useInsideScreenshot } from '@/src/common/lib/useInsideScreenshot';
import { useWebHover } from '@/src/common/lib/useWebHover';
import { useTheme } from '@/src/common/theme/provider';
import {
  parseTextLinks,
  type TextSegment,
  truncateSegments,
} from '@/src/common/util/parseTextLinks';
import { isWeb } from '@/src/common/util/platform';
import { playLongPressHaptic } from '@/src/common/util/playLongPressHaptic';

const PREVIEW_LIMIT = 240;
const PREVIEW_MAX_LINES = 8;
const MAX_DISPLAY_LIMIT = 2000;

type PostTextSize = { fontSize?: 'lg'; lineHeight?: 'lg' };
type LinkSegment = Exclude<TextSegment, { type: 'text' }>;

/**
 * Renders post body text with tappable links and mentions.
 */
export const PostText = memo(function PostText({
  content,
  expandable = false,
  large = false,
  selectable = false,
  trailing,
}: {
  content: string;
  /** Feed rendering: preview-capped with a Show more toggle. */
  expandable?: boolean;
  /** Detail-view sizing for a focused post. */
  large?: boolean;
  selectable?: boolean;
  /** Rendered inline after the last line of text. */
  trailing?: ReactNode;
}) {
  const { insideScreenshot } = useInsideScreenshot();
  const [expanded, setExpanded] = useState(false);
  const truncateToPreview = expandable && !expanded && !insideScreenshot;

  const parsedSegments = useMemo(() => parseTextLinks(content), [content]);
  const { segments, truncated } = useMemo(
    () =>
      truncateToPreview
        ? truncateSegments(parsedSegments, PREVIEW_LIMIT, PREVIEW_MAX_LINES)
        : truncateSegments(parsedSegments, MAX_DISPLAY_LIMIT),
    [parsedSegments, truncateToPreview],
  );

  const size: PostTextSize = large ? { fontSize: 'lg', lineHeight: 'lg' } : {};

  // The text as read by screen readers. The selectable UITextView has no
  // label of its own, so it would otherwise be skipped.
  const accessibilityLabel = useMemo(
    () =>
      segments.map((segment) => segment.value).join('') +
      (truncated ? '…' : ''),
    [segments, truncated],
  );

  return (
    <Text
      selectable={selectable}
      accessibilityLabel={accessibilityLabel}
      {...size}
    >
      {segments.map((segment) =>
        // Plain text stays a direct string child: the selectable
        // UITextView only turns direct strings into native text.
        segment.type === 'text' ? (
          segment.value
        ) : (
          <Segment key={segment.start} segment={segment} size={size} />
        ),
      )}
      {truncated ? '…' : ''}
      {truncateToPreview && truncated ? ' ' : null}
      {truncateToPreview && truncated ? (
        <ShowMoreToggle size={size} onPress={() => setExpanded(true)} />
      ) : null}
      {trailing ? ' ' : null}
      {trailing}
    </Text>
  );
});

function ShowMoreToggle({
  size,
  onPress,
}: {
  size: PostTextSize;
  onPress: () => void;
}) {
  const { hovered, onHoverIn, onHoverOut } = useWebHover();

  return (
    <Text
      color="accent"
      fontWeight="regular"
      accessibilityRole="button"
      {...size}
      style={hovered ? { textDecorationLine: 'underline' } : undefined}
      onPointerEnter={onHoverIn}
      onPointerLeave={onHoverOut}
      onPress={(e) => {
        e.stopPropagation?.();
        onPress();
      }}
    >
      Show more
    </Text>
  );
}

/**
 * A link/hashtag/mention segment as a tappable primary-colored piece. On web
 * it's a real anchor (hover underline, new tab for external links); on native
 * it's a Text with an onPress.
 */
function Segment({
  segment,
  size,
}: {
  segment: LinkSegment;
  size: PostTextSize;
}) {
  const { theme } = useTheme();

  const href = buildSegmentHref(segment);

  if (isWeb) {
    return (
      <Link
        className="underlineOnHover"
        href={href}
        target={segment.type === 'link' ? '_blank' : undefined}
        style={theme.atoms.accent}
        // Don't open the surrounding post card.
        onPress={(e) => e.stopPropagation?.()}
      >
        {segment.value}
      </Link>
    );
  }

  if (segment.type === 'link') {
    return (
      <ExternalLinkSegment
        url={segment.url}
        value={segment.value}
        size={size}
      />
    );
  }

  return (
    <Text
      color="accent"
      fontWeight="regular"
      {...size}
      onPress={(e) => {
        // Don't open the surrounding post card.
        e.stopPropagation?.();
        router.navigate(href);
      }}
    >
      {segment.value}
    </Text>
  );
}

function ExternalLinkSegment({
  url,
  value,
  size,
}: {
  url: string;
  value: string;
  size: PostTextSize;
}) {
  const { onPress, onLongPress } = useExternalLinkPress(url);

  // No LongPressable here: RN can't scale a Text nested in a Text, so this
  // only plays its haptic
  return (
    <Text
      color="accent"
      fontWeight="regular"
      {...size}
      onPress={onPress}
      onLongPress={() => {
        playLongPressHaptic();
        onLongPress();
      }}
    >
      {value}
    </Text>
  );
}

function buildSegmentHref(segment: LinkSegment): Href {
  switch (segment.type) {
    case 'link':
      return segment.url as Href;
    case 'hashtag':
      return {
        pathname: Routes.tabs.explore.search,
        params: { q: segment.tag },
      };
    case 'alias':
      return Routes.tabs.profile(segment.alias);
    case 'identity':
      return Routes.tabs.profile(segment.identity);
  }
}
