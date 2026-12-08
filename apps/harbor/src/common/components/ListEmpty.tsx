import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Atoms } from '@/src/common/theme/tokens';
import { Text } from './primitives/Text';

export function ListEmpty({ children }: { children: ReactNode }) {
  return (
    <View
      style={[
        Atoms.flex_1,
        Atoms.items_center,
        Atoms.justify_center,
        Atoms.p_lg,
      ]}
    >
      {typeof children === 'string' ? (
        <Text variant="body" color="muted">
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}
