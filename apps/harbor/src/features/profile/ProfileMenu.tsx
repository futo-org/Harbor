import { COLLECTION } from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { View } from 'react-native';
import DropdownMenu from '@/src/common/components/DropdownMenu';
import Icon, { type IconName } from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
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

type MenuItem = {
  key: string;
  icon: IconName;
  label: string;
  destructive?: boolean;
  onPress: () => void;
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

  const items: MenuItem[] = [];
  // On your own profile, the header's share button is enough.
  if (identityKey) {
    items.push({
      key: 'share',
      icon: 'share',
      label: 'Share',
      onPress: onSharePress,
    });
  }
  if (isModerator && !isSelf) {
    items.push({
      key: 'ban',
      icon: 'ban',
      label: 'Ban user',
      destructive: true,
      onPress: () => setShowBanSheet(true),
    });
  }
  if (!isSelf && identityKey) {
    items.push({
      key: 'report',
      icon: 'flag',
      label: 'Report',
      // Null only until the profile has loaded.
      onPress: () =>
        withIdentity(() => {
          if (profileEventId) openReportSheet(profileEventId);
        }),
    });
    items.push({
      key: 'block',
      icon: isBlocked ? 'personAdd' : 'personRemove',
      label: isBlocked ? 'Unblock user' : 'Block user',
      onPress: () => {
        if (!actor) return;
        if (isBlocked) void removeBlock(actor, identityKey);
        else void addBlock(actor, identityKey);
      },
    });
  }

  if (!identityKey) return null;

  items.push({
    key: 'info',
    icon: 'infoOutline',
    label: 'Profile info',
    onPress: () =>
      openEventInfoSheet({
        identity: identityKey,
        collection: COLLECTION.PROFILE,
      }),
  });

  return (
    <>
      <DropdownMenu>
        <DropdownMenu.Trigger hitSlop={16} style={Atoms.outline_none}>
          {({ pressed, hovered }) => (
            <View
              style={[
                Atoms.p_xs,
                Atoms.rounded_full,
                // overflow:hidden forces a rounded clip on native — without it
                // the press background renders with square corners.
                Atoms.overflow_hidden,
                (hovered || pressed) && theme.atoms.box.raised.bg,
              ]}
            >
              <Icon name="dotsVertical" color="muted" size={20} />
            </View>
          )}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          {items.map((item) => (
            <DropdownMenu.Item key={item.key} onPress={item.onPress}>
              <Icon
                name={item.icon}
                color={item.destructive ? 'danger' : 'muted'}
                size={16}
              />
              <Text
                fontWeight="bold"
                color={item.destructive ? 'danger' : undefined}
              >
                {item.label}
              </Text>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu>

      {/* Modals */}
      <BanSheet
        identityKey={identityKey}
        open={showBanSheet}
        onClose={() => setShowBanSheet(false)}
      />
    </>
  );
}
