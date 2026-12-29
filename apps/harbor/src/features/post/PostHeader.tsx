import { Link } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
import { TimeAgo } from '@/src/common/components/TimeAgo';
import { Routes } from '@/src/common/constants/routes';
import { useWebHover } from '@/src/common/lib/useWebHover';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { Username } from '@/src/features/profile/Username';

const LEFT_COL_FLEX_BASIS = 40;

export const PostHeader = memo(function PostHeader({
  repostedBy,
  repostedAt,
  showThreadLineAbove,
  hideLeftColumn = false,
}: {
  repostedBy?: string;
  repostedAt?: number;
  showThreadLineAbove: boolean;
  /** The post has no avatar column to line up with. */
  hideLeftColumn?: boolean;
}) {
  return (
    <View style={!showThreadLineAbove && Atoms.pt_md}>
      {showThreadLineAbove ? <ThreadHeader /> : null}
      {repostedBy ? (
        <RepostHeader
          identity={repostedBy}
          repostedAt={repostedAt}
          hideLeftColumn={hideLeftColumn}
        />
      ) : null}
    </View>
  );
});

function ThreadHeader() {
  const { theme } = useTheme();
  return (
    <View style={[Atoms.flex_row, Atoms.gap_md]}>
      <View style={[Atoms.align_center, { flexBasis: LEFT_COL_FLEX_BASIS }]}>
        <View
          style={[Atoms.flex_1, theme.atoms.outline, { borderLeftWidth: 2 }]}
        />
      </View>
      <View style={[Atoms.flex_1, Atoms.pt_md]} />
    </View>
  );
}

function RepostHeader({
  identity,
  repostedAt,
  hideLeftColumn,
}: {
  identity: string;
  repostedAt?: number;
  hideLeftColumn: boolean;
}) {
  const { hovered, onHoverIn, onHoverOut } = useWebHover();

  return (
    <Link href={Routes.tabs.profile(identity)} asChild>
      <Pressable
        onHoverIn={onHoverIn}
        onHoverOut={onHoverOut}
        // `asChild` merges styles into one object, so no array.
        style={StyleSheet.flatten([
          Atoms.flex_row,
          hideLeftColumn ? Atoms.gap_xs : Atoms.gap_md,
          Atoms.align_center,
          { marginTop: -4, marginBottom: 4 },
        ])}
      >
        <View
          style={
            !hideLeftColumn && [
              Atoms.items_end,
              { flexBasis: LEFT_COL_FLEX_BASIS },
            ]
          }
        >
          <Icon size={16} name="repost" color="muted" />
        </View>
        <View style={[Atoms.flex_row, Atoms.align_center, Atoms.flex_shrink_1]}>
          <Username
            identity={identity}
            variant="small"
            color="muted"
            fontWeight="bold"
            style={hovered && Atoms.text_underline}
          />
          <Text
            variant="small"
            color="muted"
            fontWeight="bold"
            style={[Atoms.flex_shrink_0, hovered && Atoms.text_underline]}
          >
            {' reposted'}
            {repostedAt ? (
              <>
                {' · '}
                <TimeAgo since={repostedAt} />
              </>
            ) : null}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}
