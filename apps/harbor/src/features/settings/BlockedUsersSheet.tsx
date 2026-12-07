import { router } from 'expo-router';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import useBlocks from '@/src/features/block/hooks/useBlocks';
import { ProfileRow } from '@/src/features/profile/ProfileRow';

export default function BlockedUsersSheet() {
  const { theme } = useTheme();
  const { actor } = usePolycentric();
  const blocks = useBlocks((s) => s.blocks);
  const removeBlock = useBlocks((s) => s.removeBlock);

  const blocked = Array.from(blocks.keys());

  const closeSheet = () => {
    if (router.canGoBack()) router.back();
  };

  return (
    <Sheet detents={[0.5, 1]} dismissible>
      <Sheet.Header title="Blocked Users" onClose={closeSheet} />
      <Sheet.Content style={[Atoms.p_0]}>
        {blocked.length === 0 ? (
          <Text color="muted" style={[Atoms.p_lg]}>
            {"You haven't blocked anyone"}
          </Text>
        ) : (
          blocked.map((identity, index) => (
            <ProfileRow
              key={identity}
              identity={identity}
              linkToProfile
              // The profile is outside this sheet's stack, so close the sheet first.
              onPress={closeSheet}
              style={[
                theme.atoms.box.primary.border,
                index < blocked.length - 1 && Atoms.border_b,
              ]}
              trailing={
                <Button
                  title="Unblock"
                  variant="secondary"
                  size="sm"
                  onPress={() => {
                    if (actor) void removeBlock(actor, identity);
                  }}
                />
              }
            />
          ))
        )}
      </Sheet.Content>
    </Sheet>
  );
}
