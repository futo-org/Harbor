import { View } from 'react-native';
import { ActionMenu } from '@/src/common/components/ActionMenu/ActionMenu';
import Icon from '@/src/common/components/Icon';
import { withIdentity } from '@/src/common/lib/authGate';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useCopyToClipboard } from '@/src/common/lib/useCopyToClipboard';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { Alert } from '@/src/common/util/Alert';
import { useEventInfoSheetStore } from '@/src/features/core/event-info/EventInfoSheet';
import { useReportSheetStore } from '@/src/features/moderation/report-sheet/useReportSheetStore';
import useBlocks from '../block/hooks/useBlocks';
import { buildPostLink } from './buildPostLink';
import usePostActions from './hooks/usePostActions';

type PostMenuProps = {
  post: PostData;
};

export default function PostMenu({ post }: PostMenuProps) {
  const { theme } = useTheme();

  const { identity: currIdentity } = useCurrentIdentity();
  const isPostAuthor = currIdentity?.identityKey === post.identity;

  const { deleteAsync } = usePostActions(post);
  const { copyToClipboard } = useCopyToClipboard({ showToast: true });

  const openReportSheet = useReportSheetStore((s) => s.openFor);
  const openEventInfoSheet = useEventInfoSheetStore((s) => s.openFor);
  const { actor } = usePolycentric();
  const addBlock = useBlocks((s) => s.addBlock);

  const onBlockPress = () =>
    withIdentity(() => {
      Alert.alert(
        'Block user?',
        'Their posts and interactions are removed from your feeds. You can unblock them in Settings.',
        [
          {
            text: 'Block',
            onPress: () => {
              if (actor) void addBlock(actor, post.identity);
            },
            style: 'destructive',
          },
          { text: 'Cancel', style: 'cancel' },
        ],
      );
    });

  const onDeletePress = async () => {
    // Wait for confirm
    const userConfirmed = await new Promise((resolve) => {
      Alert.alert(
        'Are you sure?',
        'Confirm you wish to delete this post',
        [
          {
            text: 'Confirm',
            onPress: () => resolve(true),
            style: 'destructive',
          },
          { text: 'Cancel', onPress: () => resolve(false), style: 'cancel' },
        ],
        { onDismiss: () => resolve(false) },
      );
    });

    if (!userConfirmed) return;

    await deleteAsync();
  };

  return (
    <ActionMenu
      hitSlop={16}
      style={Atoms.outline_none}
      items={[
        {
          label: 'Copy Link',
          icon: 'copy',
          onPress: () => copyToClipboard(buildPostLink(post)),
        },
        {
          label: 'Post info',
          icon: 'infoOutline',
          onPress: () => openEventInfoSheet({ signedEvent: post.signedEvent }),
        },
        isPostAuthor && {
          label: 'Delete',
          icon: 'trashBin',
          destructive: true,
          onPress: onDeletePress,
        },
        !isPostAuthor && {
          label: 'Block user',
          icon: 'personRemove',
          destructive: true,
          onPress: onBlockPress,
        },
        !isPostAuthor && {
          label: 'Report',
          icon: 'flag',
          onPress: () => withIdentity(() => openReportSheet(post.id)),
        },
      ]}
    >
      {({ pressed, hovered }) => (
        <View
          style={[
            Atoms.px_xs,
            Atoms.rounded_full,
            // overflow:hidden forces a rounded clip on native — without it the
            // press background renders with square corners.
            Atoms.overflow_hidden,
            (hovered || pressed) && theme.atoms.box.raised.bg,
          ]}
        >
          <Icon name="more" color="muted" size={16} />
        </View>
      )}
    </ActionMenu>
  );
}
