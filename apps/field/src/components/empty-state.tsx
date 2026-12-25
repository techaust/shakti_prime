import { Text, View } from 'react-native';
import { Button } from './button';

/** Nothing here: what comes next, with one button when there is somewhere to go. */
export function EmptyState({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: { label: string; onPress: () => void } | undefined;
}) {
  return (
    <View className="items-center gap-1 px-4 py-8">
      <Text className="text-center text-body-phone font-semibold text-text">{title}</Text>
      <Text className="text-center text-body-phone text-text-muted">{detail}</Text>
      {action === undefined ? null : (
        <View className="pt-3">
          <Button variant="secondary" label={action.label} onPress={action.onPress} />
        </View>
      )}
    </View>
  );
}
