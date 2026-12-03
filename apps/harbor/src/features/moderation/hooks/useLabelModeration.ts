import type { PostLabel } from '@polycentric/react-native-sdk';
import type { ModerationLabel } from '@/src/common/settings/moderationLabels';
import { useSettings } from '@/src/common/settings/useSettings';

export function useLabelModeration(labels: PostLabel[] | undefined): {
  hasWarnContent: boolean;
  warnLabels: PostLabel[];
} {
  const moderation = useSettings((s) => s.moderation);

  if (!labels || labels.length === 0) {
    return { hasWarnContent: false, warnLabels: [] };
  }

  // `hide` filters entities out of lists server-side; any that still reach the
  // client (threads, direct views) get the same warn treatment.
  const warnLabels = labels.filter((label) => {
    const level = moderation[label.value as ModerationLabel];
    return level === 'warn' || level === 'hide';
  });

  return {
    hasWarnContent: warnLabels.length > 0,
    warnLabels,
  };
}
