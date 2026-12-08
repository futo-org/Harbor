import { View } from 'react-native';
import { Text } from '@/src/common/components/primitives/Text';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { useUsername } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { mentionsToPlainText } from '@/src/common/util/parseTextLinks';
import { truncateText as truncateName } from '@/src/common/util/truncateText';

type ComposerPostEmbedProps = {
  intentText?: string;
  post: PostData;
};

export default function ComposerPostEmbed({
  intentText = 'Replying to',
  post,
}: ComposerPostEmbedProps) {
  const authorName = useUsername(post?.identity ?? null);
  const content = mentionsToPlainText(post?.content ?? '');
  // TODO: change text to reference media in general rather than images
  const contentPreview = content || (post?.media?.length ? 'Image' : '');

  const { theme } = useTheme();
  return (
    <View
      style={[
        Atoms.p_md,
        Atoms.rounded_md,
        theme.atoms.box.secondary.bg,
        theme.atoms.box.secondary.border,
        Atoms.border_b,
        { minHeight: 64, marginBottom: 10 },
      ]}
    >
      <Text variant="small">
        {intentText} {truncateName(authorName, 20)}
      </Text>
      <Text numberOfLines={2} style={{ marginTop: 2 }}>
        {contentPreview}
      </Text>
    </View>
  );
}
