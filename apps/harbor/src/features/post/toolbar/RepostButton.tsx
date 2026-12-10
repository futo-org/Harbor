import { View } from 'react-native';
import { ActionMenu } from '@/src/common/components/ActionMenu/ActionMenu';
import { openCompose } from '@/src/common/constants/routes';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { canShareUrl, nativeShareUrl } from '@/src/common/util/nativeShareUrl';
import { buildPostLink } from '../buildPostLink';
import useReposts from '../hooks/useReposts';
import PostActionButton from './PostActionButton';

type RepostButtonProps = { post: PostData };

export default function RepostButton({ post }: RepostButtonProps) {
  const { actor } = usePolycentric();
  const { hasIdentity } = useCurrentIdentity();
  const hasReposted = useReposts((s) => s.hasReposted(post.id));
  const addRepost = useReposts((s) => s.addRepost);
  const removeRepost = useReposts((s) => s.removeRepost);
  const count = (post.repostCount ?? 0) + (post.quoteCount ?? 0);

  const onRepostPress = async () => {
    if (!actor) return;

    if (hasReposted) {
      await removeRepost(actor, post.id);
    } else {
      await addRepost(actor, post);
    }
  };

  const onQuotePress = () => {
    openCompose({ quote: post.id });
  };

  const onSharePress = () => {
    nativeShareUrl(buildPostLink(post));
  };

  const button = (
    <PostActionButton
      icon="repost"
      active={hasReposted}
      variant="success"
      accessibilityLabel="Repost or quote"
      count={count}
    />
  );

  // (Signed out)
  if (!hasIdentity) return <View>{button}</View>;

  return (
    <ActionMenu
      asChild
      align="start"
      side="top"
      items={[
        {
          label: hasReposted ? 'Undo Repost' : 'Repost',
          icon: 'repost',
          destructive: hasReposted,
          onPress: onRepostPress,
        },
        { label: 'Quote', icon: 'quote', onPress: onQuotePress },
        canShareUrl && {
          label: 'Share link',
          icon: 'share',
          onPress: onSharePress,
        },
      ]}
    >
      {button}
    </ActionMenu>
  );
}
