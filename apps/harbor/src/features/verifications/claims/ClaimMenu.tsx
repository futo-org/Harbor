import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { ActionMenu } from '@/src/common/components/ActionMenu/ActionMenu';
import type { ActionMenuItem } from '@/src/common/components/ActionMenu/ActionMenuSheet';
import Icon, { type IconName } from '@/src/common/components/Icon';
import { HARBOR_APP_URL } from '@/src/common/constants/constants';
import { openCompose, Routes } from '@/src/common/constants/routes';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useCopyToClipboard } from '@/src/common/lib/useCopyToClipboard';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { Alert } from '@/src/common/util/Alert';
import { canShareUrl, nativeShareUrl } from '@/src/common/util/nativeShareUrl';
import { useReportSheetStore } from '@/src/features/moderation/report-sheet/useReportSheetStore';
import useClaimActions from '../hooks/useClaimActions';
import type { DecodedClaim } from '../hooks/useClaimById';
import { useClaimLinkShareSheetStore } from './link/ClaimLinkShareSheet';
import { claimCloneLink } from './link/lib/claim-clone-link';
import { claimLinkRoute } from './link/lib/claim-link';

// Overflow menu for a claim: anyone can share or clone it, the author can delete it,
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
  const shareItems = useClaimShareItems(claim);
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
    <ActionMenu
      hitSlop={16}
      style={Atoms.outline_none}
      items={[
        ...shareItems,
        !!cloneLink && {
          label: 'Clone',
          icon: 'copy',
          onPress: () =>
            openClaimLinkShareSheet({
              link: cloneLink,
              title: 'Clone claim',
              caption: claim.schemaName,
              hint: 'Scanning this opens the same claim for someone else to make.',
              start: {
                title: 'Clone this claim',
                onPress: () => router.navigate(claimLinkRoute(cloneLink)),
              },
            }),
        },
        isAuthor && {
          label: 'Delete',
          icon: 'trashBin',
          destructive: true,
          onPress: onDeletePress,
        },
        !isAuthor && {
          label: 'Report',
          icon: 'flag',
          onPress: () => openReportSheet(claim.id),
        },
      ]}
    >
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
    </ActionMenu>
  );
}

export function useClaimShareItems(
  claim: DecodedClaim,
): (ActionMenuItem | false)[] {
  const { copyToClipboard } = useCopyToClipboard({ showToast: true });

  return [
    {
      label: 'Share to feed',
      icon: 'quote',
      onPress: () => openCompose({ quote: claim.id }),
    },
    {
      label: 'Copy link',
      icon: 'copy',
      onPress: () => copyToClipboard(claimLink(claim)),
    },
    canShareUrl && {
      label: 'Share link',
      icon: 'share',
      onPress: () => nativeShareUrl(claimLink(claim)),
    },
  ];
}

function claimLink(claim: DecodedClaim) {
  const path = Routes.tabs.verification(
    claim.identity,
    claim.keyFingerprint,
    claim.sequence.toString(),
  );
  return `${HARBOR_APP_URL}${path}`;
}
