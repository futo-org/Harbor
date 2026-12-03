import { forwardRef } from 'react';
import type { TextInputInstance } from 'react-native';
import { View, type ViewStyle } from 'react-native';
import { Text } from '@/src/common/components/primitives/Text';
import {
  TextInput,
  type TextInputProps,
} from '@/src/common/components/primitives/TextInput';
import type { TextColor } from '@/src/common/theme/colors';
import { Spacing, type SpacingToken } from '@/src/common/theme/tokens';

interface FormFieldProps extends TextInputProps {
  label?: string;
  labelColor?: TextColor;
  labelMarginBottom?: SpacingToken;
  containerStyle?: ViewStyle;
}

export const FormField = forwardRef<TextInputInstance, FormFieldProps>(
  (
    { label, labelColor, labelMarginBottom = 'sm', containerStyle, ...props },
    ref,
  ) => {
    return (
      <View style={containerStyle}>
        {label && (
          <View style={{ marginBottom: Spacing[labelMarginBottom] }}>
            <Text color={labelColor ?? 'muted'}>{label}</Text>
          </View>
        )}
        <TextInput ref={ref} {...props} />
      </View>
    );
  },
);

FormField.displayName = 'FormField';
