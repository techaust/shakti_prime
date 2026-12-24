import { Text, View } from 'react-native';

/** How many of a form's answers are in, and when they were last kept, over a line that fills. */
export function Progress({
  done,
  total,
  words,
  note,
}: {
  done: number;
  total: number;
  /** "6 of 9 answered." */
  words: string;
  /** "Saved at 15:52." */
  note?: string | undefined;
}) {
  return (
    <View accessible className="gap-2">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
        <Text className="text-body-phone font-semibold text-text">{words}</Text>
        {note === undefined ? null : (
          <Text className="text-body-phone text-text-muted">{note}</Text>
        )}
      </View>
      <View className="h-2 overflow-hidden rounded-full bg-surface-3">
        <View
          className="h-2 rounded-full bg-accent"
          style={{ width: `${String(total === 0 ? 0 : Math.round((100 * done) / total))}%` }}
        />
      </View>
    </View>
  );
}
