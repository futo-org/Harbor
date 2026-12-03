import { Atoms } from '@/src/common/theme/tokens';
import { useTheme } from '@/src/common/theme/provider';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import RadioGroup from '../form/RadioGroup';
import Icon, { type IconName } from '../Icon';
import { Text } from '../primitives/Text';
import { Sheet } from '../sheet/Sheet';

export type TabFilterOption<T extends string> = {
  value: T;
  label: string;
  subtitle?: string;
  icon?: IconName;
};

type TabFilterSheetProps<T extends string> = {
  open: boolean;
  onClose: () => void;
  title: string;
  options: readonly TabFilterOption<T>[];
  selected: T;
  onChange: (value: T) => void;
  /** Rendered below the options, e.g. an action button. */
  children?: ReactNode;
};

/** Sheet configuring what a tab shows, opened by a `menu` tab. */
export function TabFilterSheet<T extends string>({
  open,
  onClose,
  title,
  options,
  selected,
  onChange,
  children,
}: TabFilterSheetProps<T>) {
  const { theme } = useTheme();

  return (
    <Sheet open={open} onClose={onClose} detents={['auto']} scrollable={false}>
      <Sheet.Header title={title} onClose={onClose} />
      <Sheet.Content scrollable={false} style={[Atoms.p_0, Atoms.pb_lg]}>
        <RadioGroup
          value={selected}
          onValueChange={(value) => onChange(value as T)}
        >
          {options.map((option) => (
            <RadioGroup.Item
              key={option.value}
              value={option.value}
              style={({ hovered, pressed }) => [
                Atoms.flex_row,
                Atoms.items_center,
                Atoms.gap_md,
                Atoms.py_lg,
                Atoms.px_lg,
                (pressed || hovered) && theme.atoms.box.primary.bg_hover,
              ]}
            >
              {option.icon ? (
                <Icon name={option.icon} size={24} color="primary" />
              ) : null}
              <View style={Atoms.flex_1}>
                <Text variant="title" fontWeight="regular">
                  {option.label}
                </Text>
                {option.subtitle ? (
                  <Text variant="small" color="secondary" fontWeight="regular">
                    {option.subtitle}
                  </Text>
                ) : null}
              </View>
              <RadioGroup.Indicator />
            </RadioGroup.Item>
          ))}
        </RadioGroup>
        {children}
      </Sheet.Content>
    </Sheet>
  );
}
