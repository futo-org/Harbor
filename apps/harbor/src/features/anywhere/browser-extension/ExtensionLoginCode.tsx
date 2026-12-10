import type { v2 } from '@polycentric/react-native-sdk';
import { useEffect } from 'react';
import { View } from 'react-native';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { usePolycentricContext } from '@/src/common/lib/polycentric-hooks/context';
import { publicKeyToString } from '@/src/common/lib/polycentric-hooks/helpers';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, ZIndex } from '@/src/common/theme/tokens';
import { EmojiFingerprint } from '@/src/features/identity-pairing/components/EmojiFingerprint';
import { usePairIdentityClaimer } from '@/src/features/identity-pairing/hooks/usePairIdentityClaimer';

/** Joins the Harbor tab's pairing session and shows its key's emoji. */
export function ExtensionLoginCode({
  session,
  onCancel,
}: {
  session: v2.PairingInfo;
  onCancel: () => void;
}) {
  const { theme } = useTheme();
  const { refreshCurrentIdentity } = usePolycentricContext();
  const { stage, issuerIdentity, myPublicKey, approved, join } =
    usePairIdentityClaimer(session);

  // Joining grants nothing: the tab's user approves the key by its emoji.
  useEffect(() => {
    if (stage === 'confirming' && issuerIdentity) join();
  }, [stage, issuerIdentity, join]);

  useEffect(() => {
    if (stage === 'error') onCancel();
  }, [stage, onCancel]);

  useEffect(() => {
    if (approved) void refreshCurrentIdentity();
  }, [approved, refreshCurrentIdentity]);

  return (
    <View
      style={[
        Atoms.items_center,
        Atoms.gap_md,
        Atoms.p_lg,
        Atoms.fixed,
        theme.atoms.box.primary.bg,
        theme.atoms.box.primary.border,
        Atoms.border_t,
        {
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: ZIndex.raised,
        },
      ]}
    >
      <View
        style={[
          Atoms.items_center,
          Atoms.gap_md,
          Atoms.p_lg,
          Atoms.rounded_lg,
          theme.atoms.box.secondary.bg,
        ]}
      >
        <Text fontWeight="bold">Your matching code</Text>
        <EmojiFingerprint
          publicKey={myPublicKey ? publicKeyToString(myPublicKey) : undefined}
        />
      </View>
      <Text variant="small" color="muted" style={Atoms.text_center}>
        Approve in the Harbor tab if it shows the same emoji.
      </Text>
      <Button title="Cancel" variant="tertiary" onPress={onCancel} />
    </View>
  );
}
