import { COLLECTION } from '@polycentric/react-native-sdk';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { InlineLink } from '@/src/common/components/primitives/InlineLink';
import { Text } from '@/src/common/components/primitives/Text';
import { TimeAgo } from '@/src/common/components/TimeAgo';
import { eventRoute } from '@/src/common/lib/navigation/eventRoute';
import { useCardLinkPress } from '@/src/common/lib/navigation/useCardLinkPress';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import { useLabelModeration } from '@/src/features/moderation/hooks/useLabelModeration';
import { LabelWarnOverlay } from '@/src/features/moderation/LabelWarnOverlay';
import { PostContent } from './content/PostContent';
import { formatFullTimestamp } from './formatFullTimestamp';
import { PostAuthor } from './PostAuthor';
import { PostAvatarBackdrop } from './PostAvatarBackdrop';
import { PostHeader } from './PostHeader';
import PostMenu from './PostMenu';
import { PostStatsRow } from './PostStatsRow';
import { PostToolbar } from './toolbar/PostToolbar';

interface PostProps {
  post: PostData;
  hideReplyingTo?: boolean;
  /** Used on full view pages */
  focusedView?: boolean;
  /** When true, tapping the card root is a no-op (e.g. the focused post in a conversation). */
  disablePress?: boolean;
  /** Draw a vertical line above the avatar — connects up to the previous post. */
  showThreadLineAbove?: boolean;
  /** Draw a vertical line below the avatar — connects down to the next post. */
  showThreadLineBelow?: boolean;
  /** Hide the bottom hairline (used inside conversation views where the thread line is the visual seam instead). */
  hideBottomBorder?: boolean;
  /** Round the corners of the press highlight, to match a rounded background behind the post. */
  rounded?: boolean;
  /** Show the author's avatar faded behind the post, and a small one beside their name instead of in its own column (used in feeds). */
  avatarBackdrop?: boolean;
  /** Render the link preview in its compact side-image layout (used in feeds). */
  compactLinkPreview?: boolean;
}

export const Post = memo(function Post({
  post,
  hideReplyingTo = false,
  focusedView = false,
  disablePress = false,
  showThreadLineAbove = false,
  showThreadLineBelow = false,
  hideBottomBorder = false,
  rounded = false,
  avatarBackdrop = false,
  compactLinkPreview = false,
}: PostProps) {
  const { theme } = useTheme();

  const authorIdentity = post.identity ?? null;

  const postRoute = disablePress
    ? null
    : eventRoute({ ...post, collection: COLLECTION.FEED });
  const cardLinkProps = useCardLinkPress(postRoute);

  const shownAt = post.createdAt;
  const fullTimestamp = useMemo(
    () => (shownAt ? formatFullTimestamp(shownAt) : ''),
    [shownAt],
  );

  const { hasWarnContent, warnLabels } = useLabelModeration(post.labels);
  const [warnDismissed, setWarnDismissed] = useState(false);
  const handleWarnDismiss = useCallback(() => setWarnDismissed(true), []);
  const handleWarnRestore = useCallback(() => setWarnDismissed(false), []);

  const avatar = authorIdentity ? (
    <ProfileAvatar
      identityKey={authorIdentity}
      size={avatarBackdrop ? 'sm' : 'md'}
      linkToProfile
    />
  ) : null;

  const authorRow = (
    <View style={[Atoms.flex_row, Atoms.align_center, Atoms.gap_sm]}>
      {avatarBackdrop ? avatar : null}
      <View
        style={[Atoms.flex_1, Atoms.flex_row, Atoms.gap_xs, Atoms.align_center]}
      >
        <PostAuthor identity={authorIdentity} />

        {shownAt ? (
          <>
            <Text color="muted" fontWeight="bold" style={Atoms.flex_shrink_0}>
              ·
            </Text>
            <Text color="muted" style={Atoms.flex_shrink_0}>
              {/* Same target as the card: on native it would only take the
                  card's press feedback. */}
              {isWeb && postRoute ? (
                <InlineLink href={postRoute}>
                  <TimeAgo since={shownAt} />
                </InlineLink>
              ) : (
                <TimeAgo since={shownAt} />
              )}
            </Text>
          </>
        ) : null}
      </View>

      <PostMenu post={post} />
    </View>
  );

  const body =
    hasWarnContent && !warnDismissed ? (
      <LabelWarnOverlay
        labels={warnLabels}
        authorIdentity={authorIdentity}
        onDismiss={handleWarnDismiss}
      />
    ) : (
      <PostContent
        post={post}
        hideReplyingTo={hideReplyingTo}
        compactLinkPreview={compactLinkPreview}
        focusedView={focusedView}
        labelPill={{
          labels: post.labels ?? [],
          onHide: hasWarnContent ? handleWarnRestore : undefined,
        }}
      />
    );

  return (
    <Pressable
      role="article"
      style={({ pressed }) => [
        Atoms.w_full,
        Atoms.px_md,
        rounded && Atoms.rounded_lg,
        !hideBottomBorder && [theme.atoms.box.primary.border, Atoms.border_b],
        pressed && theme.atoms.box.primary.bg_hover,
      ]}
      {...cardLinkProps}
      disabled={disablePress}
      // Not one accessibility element when it can't be pressed, so screen
      // readers and e2e tests reach the links and buttons inside.
      accessible={!disablePress}
    >
      {({ pressed }) => (
        <>
          {avatarBackdrop && authorIdentity ? (
            <PostAvatarBackdrop
              identityKey={authorIdentity}
              pressed={pressed}
            />
          ) : null}
          <PostHeader
            repostedBy={post.repostedBy}
            repostedAt={post.repostedAt}
            showThreadLineAbove={showThreadLineAbove}
            hideLeftColumn={avatarBackdrop}
          />

          {focusedView ? (
            <View style={[Atoms.pb_xs, Atoms.gap_sm]}>
              <View style={[Atoms.flex_row, Atoms.align_center, Atoms.gap_md]}>
                {avatar}
                <View style={[Atoms.flex_1, Atoms.gap_2xs]}>
                  <PostAuthor identity={authorIdentity} stacked />
                </View>
                <PostMenu post={post} />
              </View>
              <View style={Atoms.gap_2xs}>{body}</View>
              {fullTimestamp ? (
                <Text color="muted">{fullTimestamp}</Text>
              ) : null}
              <PostStatsRow post={post} />
              <PostToolbar post={post} />
            </View>
          ) : avatarBackdrop ? (
            <View style={[Atoms.pb_xs, Atoms.gap_2xs]}>
              {authorRow}
              {body}
              <PostToolbar post={post} />
            </View>
          ) : (
            <View style={[Atoms.flex_row, Atoms.gap_md]}>
              {/* Left side (avatar and thread line) */}
              <View style={[Atoms.align_center]}>
                {avatar}
                {showThreadLineBelow ? (
                  <View
                    style={[
                      Atoms.flex_1,
                      theme.atoms.outline,
                      { borderLeftWidth: 2 },
                    ]}
                  />
                ) : null}
              </View>

              <View style={[Atoms.flex_1, Atoms.pb_xs, Atoms.gap_2xs]}>
                {authorRow}
                {body}
                <PostToolbar post={post} />
              </View>
            </View>
          )}
        </>
      )}
    </Pressable>
  );
});
