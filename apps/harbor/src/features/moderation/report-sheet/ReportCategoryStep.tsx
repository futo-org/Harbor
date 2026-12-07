import { View } from 'react-native';
import RadioGroup from '@/src/common/components/form/RadioGroup';
import { Text } from '@/src/common/components/primitives/Text';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import useReportOptions, {
  type ReportOptions,
} from '../hooks/useReportOptions';

/** First step: what the report is about. */
export function ReportCategoryStep({
  value,
  onChange,
  disabled,
}: {
  /** The chosen category as a string, or empty for none yet. */
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const { options } = useReportOptions();

  return (
    <RadioGroup value={value} onValueChange={onChange} disabled={disabled}>
      <View style={[Atoms.gap_md]}>
        {options.map((option) => (
          <ReportOption key={option.value} option={option} />
        ))}
      </View>
    </RadioGroup>
  );
}

function ReportOption({ option }: { option: ReportOptions[string] }) {
  const { theme } = useTheme();

  return (
    <RadioGroup.Item
      value={option.value.toString()}
      style={({ hovered }) => [
        Atoms.flex_row,
        Atoms.items_center,
        Atoms.justify_between,
        Atoms.p_md,
        Atoms.pl_lg,
        Atoms.rounded_md,
        hovered
          ? theme.atoms.box.secondary.bg_hover
          : theme.atoms.box.secondary.bg,
      ]}
    >
      <Text fontWeight="bold">{option.label}</Text>
      <RadioGroup.Indicator />
    </RadioGroup.Item>
  );
}
