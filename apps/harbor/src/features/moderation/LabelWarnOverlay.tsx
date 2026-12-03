import { Text } from '@/src/common/components/primitives/Text';
import Icon from '@/src/common/components/Icon';
import { Atoms } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import type { PostLabel } from '@polycentric/react-native-sdk';
import { labelNames } from '@/src/features/moderation/LabelPill';
import { useLabeler } from '@/src/features/moderation/useLabeler';
import { useModerationWarningStore } from '@/src/features/moderation/useModerationWarningStore';
import { Pressable, View } from 'react-native';

/**
 * Rendered in place of labeled content (a post, a claim) when a label the
 * user has set to "warn" applies: names the labels, says who applied them,
 * and offers a button to reveal the content.
 */
export function LabelWarnOverlay({
  labels,
  authorIdentity,
  onDismiss,
}: {
  labels: PostLabel[];
  authorIdentity: string | null;
  onDismiss: () => void;
}) {
  const { theme } = useTheme();
  const openWarning = useModerationWarningStore((s) => s.openFor);

  const labeler = useLabeler(labels, authorIdentity);
  const attribution = !labeler
    ? null
    : labeler.isSubject
      ? 'Applied by the author'
      : `Applied by ${labeler.name}`;

  return (
    <View
      style={[
        Atoms.mt_xs,
        Atoms.flex_row,
        Atoms.align_center,
        Atoms.rounded_md,
        Atoms.overflow_hidden,
        theme.atoms.box.secondary.bg,
      ]}
    >
      <View
        style={[
          Atoms.flex_1,
          Atoms.flex_row,
          Atoms.align_center,
          Atoms.gap_lg,
          Atoms.pl_lg,
          Atoms.pr_md,
          Atoms.py_sm,
        ]}
      >
        <Icon name="infoOutline" color="secondary" />
        <View style={[Atoms.flex_1]}>
          <Text fontWeight="bold" color="secondary">
            Hidden for {labelNames(labels).toLowerCase()}
          </Text>
          {attribution ? (
            <Text variant="small" color="muted" fontWeight="regular">
              {attribution}
            </Text>
          ) : null}
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Show"
        onPress={() =>
          openWarning({
            labels,
            identity: authorIdentity,
            subject: 'content',
            onConfirm: onDismiss,
          })
        }
        style={({ pressed }) => [
          Atoms.px_md,
          Atoms.self_stretch,
          Atoms.justify_center,
          theme.atoms.box.secondary.bg_hover,
          pressed && Atoms.faded,
        ]}
      >
        <Text fontWeight="bold" color="secondary">
          Show
        </Text>
      </Pressable>
    </View>
  );
}
