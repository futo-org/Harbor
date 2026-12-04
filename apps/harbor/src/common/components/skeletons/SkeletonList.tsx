import { Fragment, type ReactNode } from 'react';
import { View } from 'react-native';

/** Repeats a placeholder row `count` times. */
export function SkeletonList({
  count,
  children,
}: {
  count: number;
  children: ReactNode;
}) {
  return (
    <View>
      {Array.from({ length: count }).map((_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows never reorder
        <Fragment key={i}>{children}</Fragment>
      ))}
    </View>
  );
}
