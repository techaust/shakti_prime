import { Text, View } from 'react-native';

/** Grey shapes where the day comes while the phone reads it, under a sentence that says so. */
export function Bones({ label }: { label: string }) {
  return (
    <View className="gap-6">
      <Text accessibilityLiveRegion="polite" className="text-body-phone text-text-muted">
        {label}
      </Text>
      {(['first', 'second', 'third'] as const).map((row) => (
        <View
          key={row}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          className="flex-row gap-4"
        >
          <View className="h-4 w-10 rounded-sm bg-surface-3" />
          <View className="flex-1 gap-2">
            <View className="h-4 rounded-sm bg-surface-3" />
            <View className="h-4 w-1/2 rounded-sm bg-surface-3" />
          </View>
        </View>
      ))}
    </View>
  );
}
