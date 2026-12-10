import { COLLECTION } from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { View } from 'react-native';
import { ActionMenu } from '@/src/common/components/ActionMenu/ActionMenu';
import Icon from '@/src/common/components/Icon';
import { withIdentity } from '@/src/common/lib/authGate';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { useEventInfoSheetStore } from '@/src/features/core/event-info/EventInfoSheet';
import { useReportSheetStore } from '@/src/features/moderation/report-sheet/useReportSheetStore';
import useBlocks from '../block/hooks/useBlocks';
import BanSheet from '../moderation/BanSheet';
import useModerationStatus from '../moderation/hooks/useModerationStatus';
import { useProfile } from './hooks/useProfile';
import { useProfileContext } from './ProfileContext';

type ProfileMenuProps = {
  onSharePress: () => void;
};

/**
 * The "..." context menu on a profile page. Renders nothing until the
 * profile's identity is known.
 */
export default function ProfileMenu({ onSharePress }: ProfileMenuProps) {
  const { theme } = useTheme();
  const { actor } = usePolycentric();
  const { identityKey, isSelf } = useProfileContext();
  const { isModerator } = useModerationStatus();
  const isBlocked = useBlocks((s) => s.isBlocked(identityKey ?? ''));
  const addBlock = useBlocks((s) => s.addBlock);
  const removeBlock = useBlocks((s) => s.removeBlock);

  const [showBanSheet, setShowBanSheet] = useState<boolean>(false);
  const openEventInfoSheet = useEventInfoSheetStore((s) => s.openFor);
  const openReportSheet = useReportSheetStore((s) => s.openFor);
  // Reports on an identity target its first event.
  const profileEventId = useProfile(identityKey ?? null).eventId;

  if (!identityKey) return null;

  return (
    <>
      <ActionMenu
        hitSlop={16}
        style={Atoms.outline_none}
        items={[
          { label: 'Share', icon: 'share', onPress: onSharePress },
          isModerator &&
            !isSelf && {
              label: 'Ban user',
              icon: 'ban',
              destructive: true,
              onPress: () => setShowBanSheet(true),
            },
          !isSelf && {
            label: 'Report',
            icon: 'flag',
            // Null only until the profile has loaded.
            onPress: () =>
              withIdentity(() => {
                if (profileEventId) openReportSheet(profileEventId);
              }),
          },
          !isSelf && {
            label: isBlocked ? 'Unblock user' : 'Block user',
            icon: isBlocked ? 'personAdd' : 'personRemove',
            onPress: () => {
              if (!actor) return;
              if (isBlocked) void removeBlock(actor, identityKey);
              else void addBlock(actor, identityKey);
            },
          },
          {
            label: 'Profile info',
            icon: 'infoOutline',
            onPress: () =>
              openEventInfoSheet({
                identity: identityKey,
                collection: COLLECTION.PROFILE,
              }),
          },
        ]}
      >
        {({ pressed, hovered }) => (
          <View
            style={[
              Atoms.p_xs,
              Atoms.rounded_full,
              // overflow:hidden forces a rounded clip on native
              Atoms.overflow_hidden,
              (hovered || pressed) && theme.atoms.box.raised.bg,
            ]}
          >
            <Icon name="dotsVertical" color="muted" size={20} />
          </View>
        )}
      </ActionMenu>

      {/* Modals */}
      <BanSheet
        identityKey={identityKey}
        open={showBanSheet}
        onClose={() => setShowBanSheet(false)}
      />
    </>
  );
}
