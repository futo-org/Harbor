import { v2 } from '@polycentric/react-native-sdk';
import { Pressable, View } from 'react-native';
import { Text } from '@/src/common/components/primitives/Text';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import {
  getModerationLabelEntries,
  type ModerationLabel,
} from '@/src/common/settings/moderationLabels';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';

// Mirrors `label_from_report_category` in services/moderation.
const LABEL_CATEGORIES: Record<ModerationLabel, v2.ReportCategory> = {
  hate: v2.ReportCategory.HATE,
  'self-harm': v2.ReportCategory.SELF_HARM,
  'sexually-suggestive': v2.ReportCategory.SEXUALLY_SUGGESTIVE,
  'sexually-explicit': v2.ReportCategory.SEXUALLY_EXPLICIT,
  violence: v2.ReportCategory.VIOLENCE,
};

export function LabelSheet({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (category: v2.ReportCategory) => void;
}) {
  const { theme } = useTheme();

  return (
    <Sheet
      open={open}
      onClose={onClose}
      detents={['auto']}
      header={<Sheet.Header title="Label" onClose={onClose} />}
    >
      <Sheet.Content style={Atoms.gap_md}>
        <Text color="muted">
          Files a report from you, which the moderation service publishes as a
          label if it lists you as a moderator.
        </Text>
        {getModerationLabelEntries().map((entry) => (
          <Pressable
            key={entry.key}
            accessibilityRole="button"
            onPress={() => {
              onClose();
              onSelect(LABEL_CATEGORIES[entry.key]);
            }}
            style={({ pressed, hovered }) => [
              Atoms.p_md,
              Atoms.pl_lg,
              Atoms.rounded_md,
              pressed || hovered
                ? theme.atoms.box.secondary.bg_hover
                : theme.atoms.box.secondary.bg,
            ]}
          >
            <View style={Atoms.gap_2xs}>
              <Text fontWeight="bold">{entry.name}</Text>
              <Text variant="small" color="muted">
                {entry.description}
              </Text>
            </View>
          </Pressable>
        ))}
      </Sheet.Content>
    </Sheet>
  );
}
