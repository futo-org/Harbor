import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { AppFooter } from '@/src/common/components/layout/AppFooter';
import { Routes } from '@/src/common/constants/routes';
import { useIsStoragePersistent } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { Atoms, Spacing, ZIndex } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import { PRIVATE_BROWSING_NOTICE } from '@/src/features/core/identity/SignupWidget';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Image } from 'expo-image';
import HARBOR_LOGO from '../../common/assets/images/harbor-logo-with-text.png';
import LOGO_WITH_TEXT from '../../common/assets/images/harbor-scene-splash.svg';

export default function OnboardingWelcomeScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const isStoragePersistent = useIsStoragePersistent();
  return (
    // <Screen showLeftSidebar={false}>
    //   <Screen.PrimaryColumn>
    <View style={[Atoms.flex_col, Atoms.flex_1]}>
      <View
        // Absolute column to vertically center the logo
        // (not offset by the buttons)
        style={[
          Atoms.absolute,
          Atoms.w_full,
          Atoms.p_2xl,
          Atoms.flex_1,
          Atoms.justify_center,
          Atoms.items_center,
          // Keeps the logo above the splash image, which renders after it.
          { zIndex: ZIndex.raised },
          {
            paddingTop: insets.top + Spacing['2xl'],
            paddingLeft: insets.left + Spacing['2xl'],
            paddingRight: insets.right + Spacing['2xl'],
          },
        ]}
      >
        <Image
          source={HARBOR_LOGO}
          contentFit="contain"
          style={{
            width: 120,
            height: 120,
          }}
        />
      </View>

      <View
        // Absolute column to vertically center the logo
        // (not offset by the buttons)
        style={[
          Atoms.absolute,
          Atoms.inset_0,
          Atoms.justify_center,
          Atoms.items_center,
        ]}
      >
        <Image
          source={LOGO_WITH_TEXT}
          contentFit="cover"
          style={{
            width: '100%',
            height: '100%',
          }}
        />
      </View>
      <View
        style={[
          Atoms.gap_md,
          Atoms.w_full,
          Atoms.mt_auto,
          Atoms.p_lg,
          theme.atoms.box.primary.bg,
          {
            paddingBottom: insets.bottom + Spacing.lg,
            paddingLeft: insets.left + Spacing.lg,
            paddingRight: insets.right + Spacing.lg,
          },
        ]}
      >
        {isStoragePersistent ? (
          <>
            <Button
              title="Create new identity"
              variant="primary"
              fullWidth
              href={Routes.onboarding.signup.index}
            />
            <Button
              title="I already have an identity"
              variant="tertiary"
              fullWidth
              href={Routes.onboarding.login}
            />
          </>
        ) : (
          <Text variant="small" color="muted" style={Atoms.text_center}>
            {PRIVATE_BROWSING_NOTICE}
          </Text>
        )}
        <AppFooter style={[Atoms.justify_center]} />
      </View>
    </View>
    //   </Screen.PrimaryColumn>
    // </Screen>
  );
}
