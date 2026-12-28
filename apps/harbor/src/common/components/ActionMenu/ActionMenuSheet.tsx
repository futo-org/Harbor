import type { ReactNode } from 'react';
import { Pressable } from 'react-native';
import { create } from 'zustand';
import { createThemedStyles } from '../../theme/createThemedStyles';
import { Atoms } from '../../theme/tokens';
import Icon, { type IconName } from '../Icon';
import { Text } from '../primitives/Text';
import { Sheet } from '../sheet/Sheet';

export type ActionMenuItem = {
  label: string;
  icon: IconName;
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

export const useActionMenuSheetStore = create<{
  /** Kept after closing so the native dismiss animation has content. */
  items: (ActionMenuItem | false)[];
  header: ReactNode;
  open: boolean;
  openFor: (items: (ActionMenuItem | false)[], header?: ReactNode) => void;
  close: () => void;
}>((set) => ({
  items: [],
  header: null,
  open: false,
  openFor: (items, header = null) => set({ items, header, open: true }),
  close: () => set({ open: false }),
}));

/** The one sheet every native `ActionMenu` opens */
export function ActionMenuSheet() {
  const styles = useStyles();
  const items = useActionMenuSheetStore((s) => s.items);
  const header = useActionMenuSheetStore((s) => s.header);
  const open = useActionMenuSheetStore((s) => s.open);
  const close = useActionMenuSheetStore((s) => s.close);

  return (
    <Sheet open={open} onClose={close} detents={['auto']} scrollable={false}>
      <Sheet.Content scrollable={false} style={styles.content}>
        {header}
        {items.map(
          (item) =>
            item && (
              <Pressable
                key={item.label}
                disabled={item.disabled}
                onPress={() => {
                  close();
                  item.onPress();
                }}
                style={({ pressed }) => [
                  styles.item,
                  pressed && styles.itemPressed,
                  item.disabled && styles.itemDisabled,
                ]}
              >
                <Icon
                  name={item.icon}
                  color={item.destructive ? 'danger' : 'muted'}
                  size={22}
                />
                <Text
                  fontWeight="bold"
                  color={item.destructive ? 'danger' : undefined}
                >
                  {item.label}
                </Text>
              </Pressable>
            ),
        )}
      </Sheet.Content>
    </Sheet>
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    content: [Atoms.px_sm, Atoms.pb_0],
    item: [
      Atoms.flex_row,
      Atoms.items_center,
      Atoms.gap_md,
      Atoms.py_lg,
      Atoms.px_lg,
    ],
    itemPressed: theme.atoms.box.primary.bg_hover,
    itemDisabled: Atoms.faded,
  }),
);
