import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon } from './icon';
import { useTextSize } from './text-size';

/**
 * The day as a line down the screen, the sun at the present hour (the kit's `DayLine`, drawn for a
 * phone). Each stop has its hour, its dot and its words; with large text the hour stands above them.
 */
export function DayLine({ label, children }: { label: string; children: ReactNode }) {
  return <View accessibilityLabel={label}>{children}</View>;
}

/** The dot's own width and the line's, in the drawing's pixels. */
const DOT = 20;
const LINE = 2;

function Place({
  hour,
  said = false,
  strong,
  dot,
  last,
  children,
}: {
  hour: string;
  /** The hour is in the words beside it, so a screen reader passes over it here. */
  said?: boolean;
  strong: boolean;
  dot: ReactNode;
  /** The line ends here. */
  last: boolean;
  children: ReactNode;
}) {
  const { stacked } = useTextSize();
  const time = (
    <Text
      importantForAccessibility={said ? 'no' : 'auto'}
      maxFontSizeMultiplier={stacked ? 2 : 1.2}
      className={`text-body ${strong ? 'font-semibold text-text' : 'text-text-muted'} ${stacked ? '' : 'w-12 text-right'}`}
      style={{ fontVariant: ['tabular-nums'] }}
    >
      {hour}
    </Text>
  );
  return (
    <View className="flex-row gap-3">
      {stacked ? null : <View className="pt-3">{time}</View>}
      <View className="items-center pt-3" style={{ width: DOT }}>
        {/* Down to the dot of the next stop, which stands 12 px into its own row. */}
        {last ? null : (
          <View className="absolute top-6 -bottom-3 bg-border" style={{ width: LINE }} />
        )}
        {dot}
      </View>
      <View className="flex-1 pb-2">
        {stacked ? <View className="pt-2">{time}</View> : null}
        {children}
      </View>
    </View>
  );
}

/** One stop of the day: done, the next one in a box, or later. One that opens nothing is read. */
export function DayStop({
  hour,
  state,
  title,
  lines,
  words,
  hint,
  last,
  onPress,
}: {
  hour: string;
  state: 'done' | 'next' | 'later';
  title: string;
  lines: readonly string[];
  /** The whole stop for a screen reader: its hour, what it is, where, and whether it is done. */
  words: string;
  hint?: string;
  last: boolean;
  onPress?: () => void;
}) {
  const inside = (
    <>
      <Text
        className={`text-body-phone ${
          state === 'done' ? 'font-medium text-text-muted' : 'font-semibold text-text'
        }`}
      >
        {title}
      </Text>
      {lines.map((line) => (
        <Text key={line} className="text-body-phone text-text-muted">
          {line}
        </Text>
      ))}
    </>
  );
  return (
    <Place
      hour={hour}
      said
      strong={state === 'next'}
      last={last}
      dot={
        <View
          className={`h-5 w-5 items-center justify-center rounded-full ${
            state === 'done'
              ? 'bg-surface-3'
              : state === 'next'
                ? 'border-4 border-accent bg-surface'
                : 'border-2 border-border-strong bg-surface'
          }`}
        >
          {state === 'done' ? <Icon name="done" color="text-muted" size={14} /> : null}
        </View>
      }
    >
      {onPress === undefined ? (
        <View
          accessible
          accessibilityLabel={words}
          className={`rounded-xl ${
            state === 'next' ? 'border border-border-strong bg-surface p-3' : 'pt-3 pb-1'
          }`}
        >
          {inside}
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words}
          accessibilityHint={hint}
          onPress={onPress}
          className={`min-h-control rounded-xl active:bg-surface-2 ${
            state === 'next' ? 'border border-border-strong bg-surface p-3' : 'pt-3 pb-1'
          }`}
        >
          {inside}
        </Pressable>
      )}
    </Place>
  );
}

/** The present hour: the sun on the line, and in words beside it. */
export function DayNow({ hour, words, last }: { hour: string; words: string; last: boolean }) {
  return (
    <Place
      hour={hour}
      strong
      last={last}
      dot={
        <View className="h-5 w-5 items-center justify-center rounded-full bg-surface">
          <View className="absolute inset-0 rounded-full bg-sun opacity-25" />
          <View className="h-3 w-3 rounded-full bg-sun" />
        </View>
      }
    >
      <Text className="pt-3 pb-1 text-body-phone text-text-muted">{words}</Text>
    </Place>
  );
}
