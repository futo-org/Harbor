import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { Text } from '@/src/common/components/primitives/Text';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { publicKeyToString } from '@/src/common/lib/polycentric-hooks/helpers';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { Username } from '@/src/features/profile/Username';

export function IdentitySettingsSheet({
  identityKey,
}: {
  identityKey: string;
}) {
  const { theme } = useTheme();
  const client = usePolycentric();

  const [nameExpanded, setNameExpanded] = useState(false);

  const signingKey = client.currentKeyPair?.publicKey
    ? publicKeyToString(client.currentKeyPair.publicKey)
    : '';

  return (
    <Sheet detents={[1]} dismissible>
      <Sheet.Header
        title="Identity"
        onClose={() => router.canGoBack() && router.back()}
      />
      <Sheet.Content style={[Atoms.gap_xl]}>
        {/* Hero: avatar + name */}
        <View style={[Atoms.items_center, Atoms.gap_md, { paddingTop: 8 }]}>
          <ProfileAvatar identityKey={identityKey} size="massive" />
          <View style={[Atoms.items_center, Atoms.gap_xs]}>
            <Username
              identity={identityKey}
              variant="title"
              fontWeight="bold"
              // 0 lifts the limit (`undefined` would fall back to Username's default of 1).
              numberOfLines={nameExpanded ? 0 : 2}
              ellipsizeMode="tail"
              style={[Atoms.text_center, Atoms.max_w_full]}
              onPress={() => setNameExpanded((v) => !v)}
            />
          </View>
        </View>

        {/* Details */}
        <View
          style={[
            Atoms.gap_md,
            Atoms.p_md,
            Atoms.rounded_md,
            theme.atoms.box.raised.bg,
          ]}
        >
          <View style={Atoms.gap_xs}>
            <Text variant="small" color="muted">
              IDENTITY
            </Text>
            <Text monospace selectable>
              {identityKey}
            </Text>
          </View>

          <View style={[theme.atoms.outline, Atoms.border_t]} />

          <View style={Atoms.gap_xs}>
            <Text variant="small" color="muted">
              SIGNING KEY
            </Text>
            <Text monospace selectable>
              {signingKey}
            </Text>
          </View>
        </View>
      </Sheet.Content>
    </Sheet>
  );
}

export default function IdentitySettingsScreen() {
  const { identityKey } = useCurrentIdentity();

  if (!identityKey) return null;

  return <IdentitySettingsSheet identityKey={identityKey} />;
}
