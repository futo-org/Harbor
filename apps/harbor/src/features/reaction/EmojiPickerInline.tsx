import Icon from '@/src/common/components/Icon';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import { useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { Emoji, EmojiLikeButton } from './Emoji';
import { inlineEmojis } from '@/src/common/emoji/inlineEmojis';

/** The size (width/height) of an inline emoji picker button */
const INLINE_SIZE = 36;

type EmojiPickerInlineProps = {
  selectedEmoji?: string | null;
  onSelect?: (emoji: string) => void;
  onShowMore?: () => void;
};

export default function EmojiPickerInline({
  selectedEmoji,
  onSelect,
  onShowMore,
}: EmojiPickerInlineProps) {
  const { theme } = useTheme();

  const handleSelect = useCallback(
    (emoji: string) => onSelect?.(emoji),
    [onSelect],
  );

  // A selected emoji that isn't one of the defaults (picked from the full
  // sheet) leads the list, so the active reaction is always visible.
  const emojis = useMemo(() => {
    if (!selectedEmoji || inlineEmojis.some((e) => e.emoji === selectedEmoji))
      return inlineEmojis;
    return [
      { code: [], emoji: selectedEmoji, name: selectedEmoji },
      ...inlineEmojis,
    ];
  }, [selectedEmoji]);

  return (
    <View
      style={[
        Atoms.flex_row,
        theme.atoms.box.secondary.bg,
        Atoms.px_md,
        Atoms.py_sm,
        Atoms.gap_sm,
        Atoms.rounded_full,
      ]}
    >
      {emojis.map((emoji) => (
        <Emoji
          key={emoji.name}
          emoji={emoji.emoji}
          onSelect={handleSelect}
          size={INLINE_SIZE}
          selected={selectedEmoji === emoji.emoji}
          highlightColor={theme.colors.box.raised.bg_hover}
        />
      ))}
      {onShowMore && (
        <EmojiLikeButton
          onPress={onShowMore}
          size={INLINE_SIZE}
          hitSlop={Spacing.sm}
          highlightColor={theme.colors.box.raised.bg_hover}
        >
          <Icon name="dotsVertical" size={20} color="primary" />
        </EmojiLikeButton>
      )}
    </View>
  );
}
