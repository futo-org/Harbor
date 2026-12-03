import { Text } from '@/src/common/components/primitives/Text';
import { Atoms } from '@/src/common/theme/tokens';
import { Chip } from './Chip';
import { ChipIcon } from './ChipIcon';

export function TimeChip({ createdAt }: { createdAt: bigint }) {
  const date = new Date(Number(createdAt)).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <Chip style={Atoms.pl_xs}>
      <ChipIcon name="time" />
      <Text
        variant="small"
        color="secondary"
        fontWeight="semibold"
        selectable={false}
      >
        {date}
      </Text>
    </Chip>
  );
}
