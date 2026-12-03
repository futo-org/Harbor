import { Text } from '@/src/common/components/primitives/Text';
import DropdownMenu from '@/src/common/components/DropdownMenu';
import Icon, { type IconName } from '@/src/common/components/Icon';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { Atoms } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import { Alert } from '@/src/common/util/Alert';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useReportSheetStore } from '@/src/features/moderation/report-sheet/useReportSheetStore';
import type { DecodedClaim } from '../hooks/useClaimById';
import useClaimActions from '../hooks/useClaimActions';
import { useClaimLinkShareSheetStore } from './link/ClaimLinkShareSheet';
import { claimCloneLink } from './link/lib/claim-clone-link';
import { claimLinkRoute } from './link/lib/claim-link';

// Overflow menu for a claim: anyone can clone it, the author can delete it,
// everyone else can report it.
export function ClaimMenu({
  claim,
  icon = 'dotsVertical',
  iconSize = 20,
}: {
  claim: DecodedClaim;
  icon?: IconName;
  iconSize?: number;
}) {
  const { theme } = useTheme();
  const { identityKey } = useCurrentIdentity();
  const isAuthor = identityKey === claim.identity;

  const { deleteAsync } = useClaimActions(claim);
  const openReportSheet = useReportSheetStore((s) => s.openFor);
  const openClaimLinkShareSheet = useClaimLinkShareSheetStore(
    (s) => s.openWith,
  );
  const cloneLink = useMemo(() => claimCloneLink(claim), [claim]);

  const onDeletePress = async () => {
    await new Promise((resolve, reject) => {
      Alert.alert('Are you sure?', 'Confirm you wish to delete this claim', [
        { text: 'Confirm', onPress: () => resolve(true), style: 'destructive' },
        { text: 'Cancel', onPress: () => reject(), style: 'cancel' },
      ]);
    });
    await deleteAsync();
  };

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger hitSlop={16} style={Atoms.outline_none}>
        {({ pressed, hovered }) => (
          <View
            style={[
              Atoms.p_xs,
              Atoms.rounded_full,
              Atoms.overflow_hidden,
              (hovered || pressed) && theme.atoms.box.raised.bg,
            ]}
          >
            <Icon name={icon} color="muted" size={iconSize} />
          </View>
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        {cloneLink ? (
          <DropdownMenu.Item
            onPress={() =>
              openClaimLinkShareSheet({
                link: cloneLink,
                title: 'Clone claim',
                caption: claim.schemaName,
                hint: 'Scanning this opens the same claim for someone else to make.',
                start: {
                  title: 'Clone this claim',
                  onPress: () => router.navigate(claimLinkRoute(cloneLink)),
                },
              })
            }
            testID="claim-clone"
          >
            <Icon name="copy" color="muted" size={16} />
            <Text fontWeight="bold">Clone</Text>
          </DropdownMenu.Item>
        ) : null}
        {isAuthor ? (
          <DropdownMenu.Item onPress={onDeletePress}>
            <Icon name="trashBin" color="danger" size={16} />
            <Text fontWeight="bold" color="danger">
              Delete
            </Text>
          </DropdownMenu.Item>
        ) : (
          <DropdownMenu.Item onPress={() => openReportSheet(claim.id)}>
            <Icon name="flag" color="muted" size={16} />
            <Text fontWeight="bold">Report</Text>
          </DropdownMenu.Item>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}
