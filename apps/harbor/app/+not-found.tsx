import { Button } from '@/src/common/components/primitives/Button';
import { Screen } from '@/src/common/components/layout/Layout';
import { Text } from '@/src/common/components/primitives/Text';
import { usePageTitle } from '@/src/common/lib/navigation/usePageTitle';
import { Atoms } from '@/src/common/theme/tokens';
import { View } from 'react-native';

// Without this route, expo-router renders its own fallback outside the root
// layout, so the providers never mount and the web boot skeleton never hides
export default function NotFoundScreen() {
  usePageTitle('Page not found');

  return (
    <Screen>
      <Screen.PrimaryColumn>
        <View
          style={[
            Atoms.flex_1,
            Atoms.items_center,
            Atoms.justify_center,
            Atoms.p_lg,
            Atoms.gap_lg,
          ]}
        >
          <Text color="muted">This page doesn't exist</Text>
          <Button title="Go home" variant="secondary" href="/" />
        </View>
      </Screen.PrimaryColumn>
    </Screen>
  );
}
