import { Button } from '@/src/common/components/primitives/Button';
import { Sheet } from '@/src/common/components/sheet';
import { useToast } from '@/src/common/components/toast';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks';
import { Atoms, useTheme } from '@/src/common/theme';
import useBlocks from '@/src/features/block/hooks/useBlocks';
import type { v2 } from '@polycentric/react-native-sdk';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import useReportAction from './hooks/useReportAction';
import { ReportBlockStep } from './report-sheet/ReportBlockStep';
import { ReportCategoryStep } from './report-sheet/ReportCategoryStep';
import { ReportDetailsStep } from './report-sheet/ReportDetailsStep';
import { useReportedAuthor } from './report-sheet/useReportedAuthor';
import { useReportSheetStore } from './report-sheet/useReportSheetStore';

export { useReportSheetStore };

type Stage = 'option' | 'additional' | 'block';

export function ReportSheet() {
  const eventId = useReportSheetStore((s) => s.eventId);
  const open = useReportSheetStore((s) => s.open);
  const onClose = useReportSheetStore((s) => s.close);
  const { theme } = useTheme();
  const { isPending, submit } = useReportAction();
  const toast = useToast();
  const client = usePolycentric();
  const addBlock = useBlocks((s) => s.addBlock);
  const { author, name: authorName, canBlock } = useReportedAuthor(eventId);

  // Use empty string to mean "no value" so that the radio group is consistently
  // controlled, since `value=undefined` would leave it uncontrolled.
  // Additiona info just starts empty.
  const [selected, setSelected] = useState<string>('');
  const [additionalInfo, setAdditionalInfo] = useState<string>('');
  const [blockAuthor, setBlockAuthor] = useState(true);
  const [stage, setStage] = useState<Stage>('option');

  useEffect(() => {
    if (!open) return;
    setStage('option');
    setSelected('');
    setAdditionalInfo('');
    setBlockAuthor(true);
  }, [open]);

  const stages: Stage[] = canBlock
    ? ['option', 'additional', 'block']
    : ['option', 'additional'];
  const index = stages.indexOf(stage);
  const isOption = stage === 'option';
  // The block step stays last once the block lands and it leaves `stages`.
  const isLast = stage === 'block' || index === stages.length - 1;

  const titles: Record<Stage, string> = {
    option: 'What are you reporting?',
    additional: 'Additional information',
    block: `Block ${authorName}?`,
  };

  /** Go to previous stage or close the sheet. */
  const onBackPress = () => {
    if (isOption) onClose();
    else setStage(stages[index - 1]);
  };

  const onSubmit = async () => {
    if (!selected || !eventId) return;

    await submit({
      eventId,
      category: Number(selected) as v2.ReportCategory,
      additionalInfo,
    });

    const block = canBlock && blockAuthor && author;
    if (block) void addBlock(client, author);
    toast.success(
      block ? `Report sent and ${authorName} blocked` : 'Report sent',
    );
    onClose();
  };

  const onNextPress = () => {
    if (isLast) void onSubmit();
    else setStage(stages[index + 1]);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      detents={[0.5, 0.75, 1]}
      header={
        <Sheet.Header
          title={titles[stage]}
          closeIcon={isOption ? undefined : 'chevronBack'}
          disabled={isPending}
          onClose={onBackPress}
        />
      }
      footer={
        <Sheet.Footer
          right={
            isPending ? (
              <ActivityIndicator
                size="small"
                color={theme.colors.accent}
                accessibilityLabel="Posting"
              />
            ) : (
              <Button
                size="sm"
                title={isLast ? 'Submit' : 'Next'}
                onPress={onNextPress}
                disabled={(isOption && !selected) || isPending}
              />
            )
          }
        />
      }
    >
      <Sheet.Content style={[Atoms.gap_md]}>
        {stage === 'option' ? (
          <ReportCategoryStep
            value={selected}
            onChange={setSelected}
            disabled={isPending}
          />
        ) : null}
        {stage === 'additional' ? (
          <ReportDetailsStep
            value={additionalInfo}
            onChange={setAdditionalInfo}
            disabled={isPending}
          />
        ) : null}
        {stage === 'block' ? (
          <ReportBlockStep
            name={authorName}
            checked={blockAuthor}
            onChange={setBlockAuthor}
            disabled={isPending}
          />
        ) : null}
      </Sheet.Content>
    </Sheet>
  );
}
