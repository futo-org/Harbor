import DropdownMenu from '../DropdownMenu';
import Icon from '../Icon';
import { Text } from '../primitives/Text';
import type { ActionMenuProps } from './ActionMenu';

export function ActionMenu({ items, ...triggerProps }: ActionMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger {...triggerProps} />
      <DropdownMenu.Content>
        {items.map(
          (item) =>
            item && (
              <DropdownMenu.Item key={item.label} onPress={item.onPress}>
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
