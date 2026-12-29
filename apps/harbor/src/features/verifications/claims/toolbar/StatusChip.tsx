import { Text } from '@/src/common/components/primitives/Text';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { Chip } from './Chip';
import { ChipIcon } from './ChipIcon';

export function StatusChip({
  verifiedCount = 0,
  totalCount = 0,
  verifiedByViewer,
}: {
  verifiedCount?: number;
  totalCount?: number;
  /** The viewer's own answer; shown in place of the counts when given. */
  verifiedByViewer?: boolean;
}) {
  const { theme } = useTheme();
  const verified = verifiedByViewer ?? verifiedCount > 0;
  const countLabel =
    totalCount > 0 ? `${verifiedCount}/${totalCount} verified` : 'Not verified';
  const viewerLabel = verifiedByViewer
    ? 'Verified by you'
    : 'Awaiting your verification';

  return (
    <Chip style={Atoms.pl_xs}>
      <ChipIcon
        name={verified ? 'verify' : 'close'}
        tint={
          verified
            ? {
                fg: theme.colors.success,
                bg: theme.colors.box.success.bg_subtle,
              }
            : undefined
        }
      />
      <Text
        variant="small"
        color="secondary"
        fontWeight="semibold"
        selectable={false}
      >
        {verifiedByViewer === undefined ? countLabel : viewerLabel}
      </Text>
    </Chip>
  );
}
