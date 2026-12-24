import { Text } from '@/src/common/components/primitives/Text';
import { Atoms } from '@/src/common/theme/tokens';

export function CharCount({ count, max }: { count: number; max: number }) {
  return (
    <Text
      variant="small"
      color={count >= max ? 'danger' : 'muted'}
      style={Atoms.text_right}
    >
      {count}/{max}
    </Text>
  );
}
