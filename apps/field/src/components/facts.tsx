import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useTextSize } from './text-size';

/** A record's labels and values, one line each. */
export function Facts({ children }: { children: ReactNode }) {
  return <View className="gap-3">{children}</View>;
}

/** A label and its value, side by side, or one above the other when the text is large. */
export function Fact({ label, children }: { label: string; children: string }) {
  const { stacked } = useTextSize();
  return (
    <View accessible className={stacked ? '' : 'flex-row items-start justify-between gap-4'}>
      <Text className="text-body-phone text-text-muted">{label}</Text>
      <Text
        className={`shrink text-body-phone font-medium text-text ${stacked ? '' : 'text-right'}`}
      >
        {children}
      </Text>
    </View>
  );
}
