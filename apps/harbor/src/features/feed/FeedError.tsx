import { View } from 'react-native';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { Atoms } from '@/src/common/theme/tokens';

type FeedErrorProps = {
  message?: string;
  onRetry: () => void;
};

/** Shown in place of the posts when a feed fails to load, so the screen's
 *  topbar and tabs stay put. */
export function FeedError({
  message = 'Failed to load feed',
  onRetry,
}: FeedErrorProps) {
  return (
    <View
      style={[
        Atoms.flex_1,
        Atoms.items_center,
        Atoms.justify_center,
        Atoms.p_lg,
        Atoms.gap_lg,
      ]}
    >
      <Text color="muted">{message}</Text>
      <Button title="Retry" variant="secondary" onPress={onRetry} />
    </View>
  );
}
