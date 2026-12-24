import { TextArea } from '@/src/common/components/TextArea';

/** Second step: optional free text for the moderators. */
export function ReportDetailsStep({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <TextArea
      numberOfLines={3}
      placeholder="Please provide any additional information that you think may be helpful."
      value={value}
      onChangeText={onChange}
      disabled={disabled}
    />
  );
}
