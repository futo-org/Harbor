import { Button } from '@/src/common/components/primitives/Button';
import { withIdentity } from '@/src/common/lib/authGate';
import { usePolycentricSnapshot } from '@/src/common/lib/polycentric-hooks';
import useFollows from './hooks/useFollows';

type FollowButtonProps = {
  identity: string;
};

export default function FollowButton({ identity }: FollowButtonProps) {
  const { actor } = usePolycentricSnapshot();
  const { isFollowing, addFollow, removeFollow } = useFollows();

  const following = isFollowing(identity);

  return (
    <Button
      title={following ? 'Following' : 'Follow'}
      variant={following ? 'tertiary' : 'primary'}
      size="sm"
      icon={following ? 'personCheck' : 'personAdd'}
      onPress={() =>
        withIdentity(() => {
          if (!actor) return;
          if (following) {
            void removeFollow(actor, identity);
          } else {
            void addFollow(actor, identity);
          }
        })
      }
    />
  );
}
