import { COLLECTION, v2 } from '@polycentric/react-native-sdk';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button } from '@/src/common/components/primitives/Button';
import { confirm } from '@/src/common/lib/dialogs/alert';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import type { ReportEntry } from '../lib/combine-reports';
import { serverHost } from '../serverHost';
import { LabelSheet } from './LabelSheet';

export function ReportActions({
  report,
  deletePost,
  banAuthor,
  label,
  setStatus,
}: {
  report: ReportEntry;
  deletePost: (report: ReportEntry) => Promise<void>;
  banAuthor: (report: ReportEntry) => Promise<void>;
  label: (report: ReportEntry, category: v2.ReportCategory) => Promise<void>;
  setStatus: (report: ReportEntry, status: v2.ReportStatus) => Promise<void>;
}) {
  const { theme } = useTheme();
  const [pending, setPending] = useState<boolean>(false);
  const [labelOpen, setLabelOpen] = useState<boolean>(false);
  const hosts = report.servers.map(serverHost).join(', ');
  const isPost = report.target.collection !== COLLECTION.IDENTITY;

  const run = async (label: string, action: () => Promise<void>) => {
    setPending(true);
    try {
      await action();
    } catch (err) {
      console.error(`Failed to ${label}:`, err);
    } finally {
      setPending(false);
    }
  };

  const confirmed = async (
    title: string,
    message: string,
    confirmText: string,
    action: () => Promise<void>,
  ) => {
    const ok = await confirm({ title, message, confirmText });
    if (!ok) return;
    await run(confirmText.toLowerCase(), action);
  };

  return (
    <>
      <LabelSheet
        open={labelOpen}
        onClose={() => setLabelOpen(false)}
        onSelect={(category) =>
          void run('label', () => label(report, category))
        }
      />
      <View
        style={[
          Atoms.flex_row,
          Atoms.flex_wrap,
          Atoms.items_center,
          Atoms.gap_sm,
          Atoms.px_md,
          Atoms.pb_md,
        ]}
      >
        {pending ? (
          <ActivityIndicator size="small" color={theme.colors.accent} />
        ) : report.status === v2.ReportStatus.OPEN ? (
          <>
            {isPost ? (
              <Button
                size="sm"
                variant="destructive"
                title="Delete post"
                onPress={() =>
                  void confirmed(
                    'Delete Post',
                    `Delete this post from ${hosts}?`,
                    'Delete',
                    () => deletePost(report),
                  )
                }
              />
            ) : null}
            <Button
              size="sm"
              variant="destructive"
              title="Ban user"
              onPress={() =>
                void confirmed(
                  'Ban User',
                  `Ban this user on ${hosts}? Their posts there are removed.`,
                  'Ban',
                  () => banAuthor(report),
                )
              }
            />
            <Button
              size="sm"
              variant="secondary"
              title="Label"
              onPress={() => setLabelOpen(true)}
            />
            <View style={Atoms.flex_1} />
            <Button
              size="sm"
              variant="tertiary"
              title="Dismiss"
              onPress={() =>
                void run('dismiss', () =>
                  setStatus(report, v2.ReportStatus.DISMISSED),
                )
              }
            />
            <Button
              size="sm"
              variant="tertiary"
              title="Mark as resolved"
              onPress={() =>
                void run('resolve', () =>
                  setStatus(report, v2.ReportStatus.RESOLVED),
                )
              }
            />
          </>
        ) : (
          <>
            <View style={Atoms.flex_1} />
            <Button
              size="sm"
              variant="tertiary"
              title="Reopen"
              onPress={() =>
                void run('reopen', () =>
                  setStatus(report, v2.ReportStatus.OPEN),
                )
              }
            />
          </>
        )}
      </View>
    </>
  );
}
