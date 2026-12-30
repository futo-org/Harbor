import { FetchMode, type v2 } from '@polycentric/react-native-sdk';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { AVATAR_SIZE_MAP } from '@/src/common/components/Avatar/Avatar';
import { Text } from '@/src/common/components/primitives/Text';
import { Block } from '@/src/common/components/skeletons/Block';
import { useShimmerOpacity } from '@/src/common/components/skeletons/useShimmerOpacity';
import { getKeyFingerprint } from '@/src/common/lib/polycentric-hooks/helpers';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Spacing, typography } from '@/src/common/theme/tokens';
import { useClaimById } from '../hooks/useClaimById';
import { useClaimVerifiers } from '../hooks/useClaimVerifiers';
import { ClaimListItem } from './ClaimListItem';

const AUTHOR_HEIGHT = AVATAR_SIZE_MAP.sm;
const TITLE_HEIGHT = typography.lineHeight.md;
const CHIP_HEIGHT = 30;
const BODY_HEIGHT =
  TITLE_HEIGHT +
  CHIP_HEIGHT +
  Spacing.sm + // Gap between the rows
  2 * Spacing.md + // Vertical padding
  2; // Borders
const AUTHOR_ROW_HEIGHT = AUTHOR_HEIGHT + Spacing.sm;

type ClaimEmbedProps = {
  eventKey: v2.EventKey;
  /** Previews should not be clickable links. */
  preview?: boolean;
  /** Quotes of events authored by the same identity will omit the author line */
  quotedBy?: string;
};

export function ClaimEmbed({
  eventKey,
  preview = false,
  quotedBy,
}: ClaimEmbedProps) {
  const hideAuthor = !!quotedBy && quotedBy === eventKey.identity;

  const { claim, isLoading } = useClaimById(
    eventKey.identity,
    getKeyFingerprint(eventKey.signedBy),
    eventKey.sequence,
    FetchMode.OfflineFirst,
  );

  const status = useClaimVerifiers(claim?.id, claim?.schemaName);
  const hasStatus = !status.isLoading || status.totalCount > 0;

  if (!claim) {
    return (
      <EmbedPlaceholder hideAuthor={hideAuthor}>
        {isLoading ? (
          <EmbedSkeleton hideAuthor={hideAuthor} />
        ) : (
          <Text color="muted">This claim is unavailable.</Text>
        )}
      </EmbedPlaceholder>
    );
  }

  return (
    <View style={preview && { pointerEvents: 'none' }}>
      <ClaimListItem
        claim={{ ...claim, status: hasStatus ? status : undefined }}
        embedded
        hideAuthor={hideAuthor}
        linkToClaim={!preview}
      />
    </View>
  );
}

function EmbedPlaceholder({
  hideAuthor,
  children,
}: {
  hideAuthor: boolean;
  children: ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        Atoms.justify_center,
        Atoms.px_md,
        Atoms.rounded_md,
        Atoms.mt_sm,
        Atoms.border,
        theme.atoms.outline,
        { height: BODY_HEIGHT + (hideAuthor ? 0 : AUTHOR_ROW_HEIGHT) },
      ]}
    >
      {children}
    </View>
  );
}

function EmbedSkeleton({ hideAuthor }: { hideAuthor: boolean }) {
  const animatedStyle = useShimmerOpacity();
  return (
    <Animated.View style={[Atoms.gap_sm, animatedStyle]}>
      {hideAuthor ? null : (
        <View style={[Atoms.flex_row, Atoms.align_center, Atoms.gap_sm]}>
          <Block width={AUTHOR_HEIGHT} height={AUTHOR_HEIGHT} />
          <Block width={100} />
        </View>
      )}
      <View style={[Atoms.justify_center, { height: TITLE_HEIGHT }]}>
        <Block width="60%" />
      </View>
      <Block width={80} height={CHIP_HEIGHT} />
    </Animated.View>
  );
}
