import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon } from './icon';

/** One question with its choices, of which one holds; a screen reader hears them as one set. */
export function ChoiceGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text className="text-body-phone font-medium text-text">{label}</Text>
      {children}
    </View>
  );
}

/** A choice of several, with a round mark that fills when it holds. */
export function Choice({
  label,
  detail,
  selected,
  onPress,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={detail === undefined ? label : `${label}, ${detail}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`min-h-control flex-row items-center gap-3 rounded-md px-3 py-2 ${
        selected
          ? 'border-2 border-accent bg-accent-soft'
          : 'border border-border-strong bg-surface'
      }`}
    >
      <View
        className={`h-5 w-5 items-center justify-center rounded-full border-2 ${
          selected ? 'border-accent' : 'border-border-strong'
        }`}
      >
        {selected ? <View className="h-2 w-2 rounded-full bg-accent" /> : null}
      </View>
      <Words label={label} detail={detail} />
    </Pressable>
  );
}

/** Yes or no to one thing, with a square mark that is ticked when it is yes. */
export function Tick({
  label,
  detail,
  checked,
  onPress,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={detail === undefined ? label : `${label}, ${detail}`}
      accessibilityState={{ checked }}
      onPress={onPress}
      className={`min-h-control flex-row items-center gap-3 rounded-md px-3 py-2 ${
        checked ? 'border-2 border-accent bg-accent-soft' : 'border border-border-strong bg-surface'
      }`}
    >
      <View
        className={`h-5 w-5 items-center justify-center rounded-sm border-2 ${
          checked ? 'border-accent bg-accent' : 'border-border-strong'
        }`}
      >
        {checked ? <Icon name="done" color="accent-fg" size={12} /> : null}
      </View>
      <Words label={label} detail={detail} />
    </Pressable>
  );
}

function Words({ label, detail }: { label: string; detail: string | undefined }) {
  return (
    <View className="flex-1">
      <Text className="text-body-phone text-text">{label}</Text>
      {detail === undefined ? null : (
        <Text className="text-body-dense text-text-muted">{detail}</Text>
      )}
    </View>
  );
}
