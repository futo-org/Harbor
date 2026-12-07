import { View } from 'react-native';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { Atoms } from '@/src/common/theme/tokens';
import { useOnboardingLinks } from '@/src/features/onboarding/hooks/useOnboardingLinks';
import { TermsAgreement } from '@/src/features/onboarding/TermsAgreement';

export default function LoginScreen() {
  const links = useOnboardingLinks();

  return (
    <View style={Atoms.gap_sm}>
      <Text variant="title" style={Atoms.mb_lg}>
        Choose a login method
      </Text>
      <Button
        title="Pair with existing device"
        variant="primary"
        fullWidth
        href={links.pair}
      />
      <Button
        title="Recover using backup"
        variant="tertiary"
        fullWidth
        href={links.recover}
      />
      <View style={Atoms.mt_md}>
        <TermsAgreement
          action="Pair with existing device"
          altAction="Recover using backup"
        />
      </View>
    </View>
  );
}
