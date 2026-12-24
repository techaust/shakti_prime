import { Children, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { whole } from '../dates';
import { Icon } from './icon';
import { useTextSize } from './text-size';

/**
 * One question with its choices, of which one holds; a screen reader hears them as one set, with
 * what is wrong. Two short choices stand side by side (`pair`), until the text is large.
 */
export function ChoiceGroup({
  label,
  pair = false,
  error,
  children,
}: {
  label: string;
  pair?: boolean;
  error?: string | undefined;
  children: ReactNode;
}) {
  const { stacked } = useTextSize();
  return (
    <View
      className="gap-2"
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      {...(error === undefined ? {} : { accessibilityHint: error })}
    >
      <Text className="text-body-phone font-medium text-text">{label}</Text>
      {pair && !stacked ? (
        <View className="flex-row items-stretch gap-2">
          {Children.map(children, (choice) => (
            <View className="flex-1">{choice}</View>
          ))}
        </View>
      ) : (
        children
      )}
      <Wrong>{error}</Wrong>
    </View>
  );
}

/** What is wrong with an answer and what to do, under it. */
export function Wrong({ children }: { children: string | undefined }) {
  if (children === undefined) return null;
  return (
    <View accessibilityLiveRegion="polite" className="flex-row items-start gap-2">
      <Icon name="needsYou" color="danger" size={16} />
      <Text className="flex-1 text-body-dense text-danger">{children}</Text>
    </View>
  );
}

/** A choice of several, with a round mark that fills when it holds. */
export function Choice({
  label,
  detail,
  number,
  selected,
  onPress,
}: {
  label: string;
  detail?: string;
  /** A document's number under it, drawn in one piece and read out as it is written. */
  number?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { lines } = useTextSize();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={[label, detail, number].filter((v) => v !== undefined).join(', ')}
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`min-h-control grow flex-row items-center gap-3 rounded-md px-3 py-2 ${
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
      <Words
        label={label}
        detail={detail ?? (number === undefined ? undefined : lines(whole(number)))}
      />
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
