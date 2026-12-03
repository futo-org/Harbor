import {
  Atoms,
  type FontWeightToken,
  typography,
} from '@/src/common/theme/tokens';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import type { TextColor } from '@/src/common/theme/colors';
import type { Meta, StoryObj } from '@storybook/react-native';
import { View } from 'react-native';
import { Text, type TextVariant, VARIANT_CONFIG } from './Text';

const VARIANTS = Object.keys(VARIANT_CONFIG) as TextVariant[];
const FONT_WEIGHTS = Object.keys(typography.fontWeight) as FontWeightToken[];
const TEXT_COLORS: TextColor[] = [
  'primary',
  'secondary',
  'muted',
  'accent',
  'danger',
  'success',
  'warning',
  'light',
  'dark',
];

const meta = {
  title: 'Primitives/Text',
  component: Text,
  args: {
    children: 'The quick brown fox jumps over the lazy dog 🦊',
    variant: 'body',
    color: 'primary',
    monospace: false,
    selectable: false,
  },
  argTypes: {
    children: { control: 'text' },
    variant: { control: 'select', options: VARIANTS },
    color: { control: 'select', options: TEXT_COLORS },
    fontWeight: { control: 'select', options: FONT_WEIGHTS },
    fontSize: {
      control: 'select',
      options: Object.keys(typography.fontSize),
    },
    lineHeight: {
      control: 'select',
      options: Object.keys(typography.lineHeight),
    },
    numberOfLines: { control: 'number' },
  },
  decorators: [
    (Story) => {
      const styles = useStyles();
      return (
        <View style={styles.story}>
          <Story />
        </View>
      );
    },
  ],
} satisfies Meta<typeof Text>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

export const Variants: Story = {
  parameters: {
    controls: { include: ['children', 'color', 'monospace'] },
  },
  render: (args) => {
    const styles = useStyles();
    return (
      <View style={styles.sections}>
        {VARIANTS.map((variant) => {
          const { size, defaultWeight } = VARIANT_CONFIG[variant];
          return (
            <View key={variant} style={styles.labelled}>
              <Text variant="small" color="muted">
                {`${variant} - ${typography.fontSize[size]}/${typography.lineHeight[size]} ${defaultWeight}`}
              </Text>
              <Text {...args} variant={variant} />
            </View>
          );
        })}
      </View>
    );
  },
};

export const Colors: Story = {
  parameters: {
    controls: { include: ['children', 'variant', 'monospace'] },
  },
  render: (args) => {
    const styles = useStyles();
    return (
      <View style={styles.sections}>
        {TEXT_COLORS.map((color) => (
          <View key={color} style={styles.labelled}>
            <Text variant="small" color="muted">
              {color}
            </Text>
            <Text {...args} color={color} />
          </View>
        ))}
      </View>
    );
  },
};

const useStyles = createThemedStyles((_theme, define) =>
  define({
    story: Atoms.p_lg,
    sections: Atoms.gap_xl,
    labelled: Atoms.gap_xs,
  }),
);
