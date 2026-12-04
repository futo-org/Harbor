import { Pressable } from 'react-native';
import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
import { useCopyToClipboard } from '@/src/common/lib/useCopyToClipboard';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';

export function CopyLinkComponent({ link }: { link: string }) {
  const { theme } = useTheme();
  const { copyToClipboard, justCopied } = useCopyToClipboard({
    showToast: true,
  });

  return (
    <Pressable
      onPress={() => copyToClipboard(link)}
      style={({ hovered }) => [
        Atoms.flex_row,
        Atoms.items_center,
        Atoms.gap_sm,
        Atoms.p_md,
        Atoms.rounded_md,
        hovered ? theme.atoms.box.raised.bg_hover : theme.atoms.box.raised.bg,
      ]}
    >
      <Text
        variant="body"
        // Identity keys make the link too long to fit; it's here to copy.
        numberOfLines={1}
        monospace
        style={Atoms.flex_1}
      >
        {link}
      </Text>
      <Icon
        name={justCopied ? 'checkmark' : 'copy'}
        size={18}
        color={justCopied ? 'success' : 'muted'}
      />
    </Pressable>
  );
}
