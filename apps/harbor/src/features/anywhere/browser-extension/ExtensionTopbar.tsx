import { Image } from 'expo-image';
import { View } from 'react-native';
import HARBOR_LOGO from '@/src/common/assets/images/harbor-logo-256.png';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { TOPBAR_HEIGHT } from '@/src/common/components/metrics';
import { Text } from '@/src/common/components/primitives/Text';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';

/** The extension's top bar: its name, and who it is signed in as. */
export function ExtensionTopbar() {
  const { theme } = useTheme();
  const { identity } = useCurrentIdentity();

  return (
    <View
      style={[
        Atoms.flex_row,
        Atoms.align_center,
        Atoms.gap_sm,
        Atoms.px_md,
        {
          // As the app's Topbar.
          height: TOPBAR_HEIGHT,
        },
        theme.atoms.box.primary.border,
        Atoms.border_b,
      ]}
    >
      <Image
        source={HARBOR_LOGO}
        contentFit="contain"
        style={{ width: 36, height: 36 }}
      />
      <Text
        variant="title"
        fontWeight="bold"
        numberOfLines={1}
        style={Atoms.flex_1}
      >
        Harbor{' '}
        <Text variant="title" fontWeight="regular">
          Anywhere
        </Text>
      </Text>
      {identity?.identityKey ? (
        <ProfileAvatar identityKey={identity.identityKey} size="sm" />
      ) : null}
    </View>
  );
}
