import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import FollowButton from '@/src/features/follow/FollowButton';
import { ProfileRow } from '@/src/features/profile/ProfileRow';

export function FollowableProfileRow({ identity }: { identity: string }) {
  const { theme } = useTheme();
  const { identityKey } = useCurrentIdentity();
  const isSelf = identityKey === identity;

  return (
    <ProfileRow
      identity={identity}
      linkToProfile
      style={[theme.atoms.box.primary.border, Atoms.border_b]}
      trailing={!isSelf ? <FollowButton identity={identity} /> : undefined}
    />
  );
}
