import { Spacing } from '../../theme/tokens';
import DropdownMenu from '../DropdownMenu';
import Icon from '../Icon';
import { Text } from '../primitives/Text';
import type { ActionMenuProps } from './ActionMenu';

export function ActionMenu({
  items,
  align,
  side,
  ...triggerProps
}: ActionMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger {...triggerProps} />
      <DropdownMenu.Content
        align={align}
        side={side}
        sideOffset={Spacing.xs}
        // The dropdown refocuses its trigger on close, stealing focus from whatever an item opened (e.g. the Quote composer)
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        {items.map(
          (item) =>
            item && (
              <DropdownMenu.Item
                key={item.label}
                disabled={item.disabled}
                onPress={item.onPress}
              >
                <Icon
                  name={item.icon}
                  color={item.destructive ? 'danger' : 'muted'}
                  size={16}
                />
                <Text
                  fontWeight="bold"
                  color={item.destructive ? 'danger' : undefined}
                >
                  {item.label}
                </Text>
              </DropdownMenu.Item>
            ),
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}
