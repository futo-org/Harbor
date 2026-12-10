import type { v2 } from '@polycentric/react-native-sdk';
import { useEffect } from 'react';
import { View } from 'react-native';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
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
  const { client } = usePolycentric();
  const { stage, issuerIdentity, pendingLogin, approved, join } =
    usePairIdentityClaimer(session);
  const myPublicKey = pendingLogin?.publicKey;

  // Joining grants nothing: the tab's user approves the key by its emoji.
  useEffect(() => {
    if (stage === 'confirming' && issuerIdentity) join();
  }, [stage, issuerIdentity, join]);

  useEffect(() => {
    if (stage === 'error') onCancel();
  }, [stage, onCancel]);

  // Handle success
  useEffect(() => {
    if (!approved || !pendingLogin) return;
    client.loginAs(pendingLogin.actor).catch((e) => {
      console.error('Login failed:', e);
    });
  }, [approved, pendingLogin, client]);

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
