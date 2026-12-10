import { COLLECTION, FetchMode, type v2 } from '@polycentric/react-native-sdk';
import { View } from 'react-native';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { ProfileRow } from '@/src/features/profile/ProfileRow';
import type { ReportEntry } from '../lib/combine-reports';
import { ModeratedPost, useModeratedPost } from '../ModeratedPost';
import { ReportActions } from './ReportActions';
import { ReportHeader } from './ReportHeader';

export function ReportItem({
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
  const target = report.target;
  // A report on an identity event is a report on the identity.
  const identity =
    target.collection === COLLECTION.IDENTITY ? target.identity : null;
  const { post, isLoading } = useModeratedPost(identity ? undefined : target);

  return (
    <View style={[theme.atoms.box.primary.border, Atoms.border_b]}>
      <ReportHeader report={report} />
      {identity ? (
        <ProfileRow identity={identity} fetchMode={FetchMode.Default} />
      ) : (
        <ModeratedPost post={post} isLoading={isLoading} />
      )}
      <ReportActions
        report={report}
        deletePost={deletePost}
        banAuthor={banAuthor}
        label={label}
        setStatus={setStatus}
      />
    </View>
  );
}
