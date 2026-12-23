import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

/** A part of a page under its heading, read and not boxed. */
export function Section({
  title,
  note,
  children,
}: {
  title: string;
  /** A few words beside the heading: "4 items". */
  note?: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-3 pt-2">
      <View className="flex-row flex-wrap items-baseline justify-between gap-2">
        <Text accessibilityRole="header" className="text-h3 font-semibold text-text">
          {title}
        </Text>
        {note === undefined ? null : (
          <Text className="text-body-dense text-text-muted">{note}</Text>
        )}
      </View>
      {children}
    </View>
  );
}
