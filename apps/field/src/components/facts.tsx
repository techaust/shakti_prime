import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useTextSize } from './text-size';

/** A record's labels and values, one line each. */
export function Facts({ children }: { children: ReactNode }) {
  return <View className="gap-3">{children}</View>;
}

/**
 * A label and its value, side by side, or one above the other when the text is large. Side by side
 * the label gives way first, so that a long one never pushes its value off the screen.
 */
export function Fact({
  label,
  long = false,
  children,
}: {
  label: string;
  /** The value may take a line or more of its own, and stands under its label at any size. */
  long?: boolean;
  children: string;
}) {
  const { stacked: large, lines } = useTextSize();
  const stacked = long || large;
  return (
    <View accessible className={stacked ? '' : 'flex-row items-start justify-between gap-4'}>
      <Text className="shrink text-body-phone text-text-muted">{label}</Text>
      <Text
        className={`text-body-phone font-medium text-text ${
          stacked ? 'shrink' : 'shrink-0 text-right'
        }`}
        style={stacked ? undefined : { maxWidth: '60%' }}
      >
        {lines(children)}
      </Text>
    </View>
  );
}
