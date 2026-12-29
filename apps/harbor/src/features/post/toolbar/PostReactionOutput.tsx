import { FetchMode } from '@polycentric/react-native-sdk';
import type { TriggerRef } from '@rn-primitives/hover-card';
import { useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { EmojiImage } from '@/src/common/components/EmojiImage';
import HoverCard from '@/src/common/components/HoverCard';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { useInsideScreenshot } from '@/src/common/lib/useInsideScreenshot';
import { useTutorialHintsStore } from '@/src/common/lib/useTutorialHintsStore';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { hasPointerHover } from '@/src/common/util/platform';
import { useReactionDetailsSheetStore } from '@/src/features/reaction/ReactionDetailsSheet';
import { ReactionSummaryCard } from '@/src/features/reaction/ReactionSummaryCard';
import usePostReactions from '@/src/features/reaction/usePostReactions';
import { previewOtherReactions } from '@/src/features/reaction/util';
import useReactions from '../../reaction/useReactions';

/** Max number of stacked emojis, and of emoji lines in the summary card. */
const MAX_STACKED = 4;

const EMOJI_SIZE = 18;

// Opening the summary fetches the reactions, so a cursor passing over the
// feed shouldn't open it.
const SUMMARY_OPEN_DELAY_MS = 200;

type PostReactionOutputProps = {
  post: PostData;
};

export default function PostReactionOutput({ post }: PostReactionOutputProps) {
  const { theme } = useTheme();
  const { insideScreenshot } = useInsideScreenshot();
  const myReaction = useReactions((s) => s.reactions.get(post.id));
  const myEmoji =
    !insideScreenshot && myReaction?.positive && myReaction.emoji
      ? myReaction.emoji
      : undefined;

  const others = useMemo(
    () => previewOtherReactions(post, myEmoji, MAX_STACKED),
    [post, myEmoji],
  );

  const dismissHint = useTutorialHintsStore((state) => state.dismissHint);

  const openReactionDetails = useReactionDetailsSheetStore((s) => s.openFor);
  const summaryTriggerRef = useRef<TriggerRef>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  // Cached reactions are enough for the summary, so a repeat hover sends no
  // request. Opening the sheet refreshes them. Closed, the query stops but
  // still returns the cached reactions, which the card shows while fading out.
  const summaryReactions = usePostReactions(post, {
    fetchMode: FetchMode.OfflineFirst,
    enabled: summaryOpen,
  });

  const hasReactions = others.length > 0 || myEmoji !== undefined;

  // Display a button with a preview of the reactions if there is at least
  // one reaction to show
  const previewButton = hasReactions ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="View reactions"
      onPress={() => {
        summaryTriggerRef.current?.close();
        dismissHint('openReactionDetails');
        openReactionDetails(post);
      }}
      style={({ pressed, hovered }) => [
        Atoms.flex_row,
        Atoms.align_center,
        Atoms.rounded_full,
        Atoms.cursor_pointer,
        hovered && Atoms.faded_subtle,
        pressed && Atoms.faded,
      ]}
      hitSlop={16}
    >
      {/** Render our own emoji on top with full opacity, if present: */}
      {myEmoji ? (
        <View style={{ zIndex: 2 }}>
          <EmojiImage sequence={myEmoji} size={EMOJI_SIZE} />
        </View>
      ) : null}
      {others.length > 0 ? (
        /** Render other reactions dimmed, behind our own: */
        <View
          needsOffscreenAlphaCompositing
          style={[
            Atoms.flex_row,
            Atoms.align_center,
            { zIndex: 1 },
            /** Tuck under our reaction if we have one: */
            myEmoji && { marginLeft: -6 },
          ]}
        >
          {others.map((emoji, i) => (
            <View
              key={emoji}
              style={[
                { zIndex: others.length - i },
                i > 0 && { marginLeft: -6 },
              ]}
            >
              <EmojiImage sequence={emoji} size={EMOJI_SIZE} />
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  ) : null;

  if (!previewButton) return null;

  const output = hasPointerHover ? (
    <HoverCard openDelay={SUMMARY_OPEN_DELAY_MS} onOpenChange={setSummaryOpen}>
      <HoverCard.Trigger asChild ref={summaryTriggerRef}>
        {previewButton}
      </HoverCard.Trigger>
      <HoverCard.Content
        side="top"
        align="end"
        sideOffset={Spacing.xs}
        ready={!summaryReactions.isLoading && !summaryReactions.isError}
      >
        <ReactionSummaryCard
          post={post}
          groups={summaryReactions.groups}
          maxLines={MAX_STACKED}
        />
      </HoverCard.Content>
    </HoverCard>
  ) : (
    previewButton
  );

  return (
    // Opaque, as a feed post has the author's avatar behind it. Outside the
    // button, which turns translucent while hovered or pressed.
    <View
      style={[
        Atoms.px_xs,
        { paddingVertical: Spacing['2xs'] },
        Atoms.rounded_full,
        theme.atoms.box.primary.bg,
      ]}
    >
      {output}
    </View>
  );
}
