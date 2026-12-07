import { View } from 'react-native';
import DropdownMenu from '@/src/common/components/DropdownMenu';
import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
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
    <View style={[]}>
      <DropdownMenu>
        <DropdownMenu.Trigger asChild>{button}</DropdownMenu.Trigger>
        <DropdownMenu.Content
          align="start"
          side="top"
          // On web the dropdown refocuses its trigger on close, stealing focus from the Quote composer
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <DropdownMenu.Item onPress={onRepostPress}>
            <Icon
              name="repost"
              color={hasReposted ? 'danger' : 'muted'}
              size={16}
            />
            <Text fontWeight="bold" color={hasReposted ? 'danger' : 'primary'}>
              {hasReposted ? 'Undo Repost' : 'Repost'}
            </Text>
          </DropdownMenu.Item>
          <DropdownMenu.Item onPress={onQuotePress}>
            <Icon name="quote" color="muted" size={16} />
            <Text fontWeight="bold">Quote</Text>
          </DropdownMenu.Item>
          {canShareUrl ? (
            <DropdownMenu.Item onPress={onSharePress}>
              <Icon name="share" color="muted" size={16} />
              <Text fontWeight="bold">Share link</Text>
            </DropdownMenu.Item>
          ) : null}
        </DropdownMenu.Content>
      </DropdownMenu>
    </View>
  );
}
