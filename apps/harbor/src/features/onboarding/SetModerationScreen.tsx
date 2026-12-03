import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { CONTENT_POLICY_URL } from '@/src/common/constants/constants';
import { Atoms } from '@/src/common/theme/tokens';
import { useSignup } from '@/src/features/onboarding/signup/SignupContext';
import { Link, router } from 'expo-router';
import { View } from 'react-native';

export default function SetModerationScreen() {
  const { finish } = useSignup();

  return (
    <View style={[Atoms.flex_col, Atoms.flex_1]}>
      <View style={[Atoms.flex_1, Atoms.gap_sm, Atoms.min_h_0]}>
        <Text variant="title">Device content moderation</Text>
        <Text variant="body" color="muted">
          Content moderation only filters what you see on this device if you are
          using the default futo.org server.
        </Text>
        <Text variant="body" color="muted">
          You will still be able to create posts that violate these settings.
        </Text>
        <Text variant="body" color="muted">
          Polycentric will never block or censor content.
        </Text>
        <Text variant="body" color="muted">
          This setting can be changed at any time in your settings.
        </Text>
        <Link
          href={CONTENT_POLICY_URL}
          target="_blank"
          accessibilityRole="link"
        >
          <Text variant="body" color="muted">
            Content policy for the FUTO servers ↗
          </Text>
        </Link>
        <Text variant="body" color="accent">
          dev note: Make this more succinct. maybe put some in an info window.
        </Text>
      </View>
      <Button
        style={Atoms.mt_auto}
        title="Finish"
        variant="primary"
        fullWidth
        onPress={finish}
      />
    </View>
  );
}
