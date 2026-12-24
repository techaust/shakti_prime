import type { ReactNode } from 'react';
import { scale } from '@shakti/tokens';
import { Text, useWindowDimensions, View } from 'react-native';
import { Icon } from './icon';
import { useTextSize } from './text-size';

/** A job's steps down a line, in their order. */
export function StepLine({ label, children }: { label: string; children: ReactNode }) {
  return <View accessibilityLabel={label}>{children}</View>;
}

/** The dot's own width and the line's, as on the day's line. */
const DOT = 20;
const LINE = 2;

/**
 * One step: done with its day at the end of its line, the open one with its visit and its work
 * under it, or a later one. A screen reader hears the step with where it stands.
 */
export function Step({
  state,
  title,
  note,
  words,
  last,
  children,
}: {
  state: 'done' | 'open' | 'later';
  title: string;
  /** Its day, its visit, or that it waits to be sent. */
  note?: string | undefined;
  /** The step and where it stands, for a screen reader. */
  words: string;
  last: boolean;
  /** Its work, as rows. */
  children?: ReactNode;
}) {
  const { stacked } = useTextSize();
  const { fontScale } = useWindowDimensions();
  // In the middle of the title's first line, at any size of it.
  const down = Math.max(0, (scale.font['body-phone'].line * fontScale - DOT) / 2);
  const beside = state === 'done' && !stacked;
  return (
    <View className="flex-row gap-3">
      <View className="items-center" style={{ width: DOT, paddingTop: down }}>
        {last ? null : (
          <View
            className="absolute bg-border"
            style={{ width: LINE, top: down + DOT / 2, bottom: -down - DOT / 2 }}
          />
        )}
        <View
          className={`h-5 w-5 items-center justify-center rounded-full ${
            state === 'done'
              ? 'bg-surface-3'
              : state === 'open'
                ? 'border-4 border-accent bg-surface'
                : 'border-2 border-border-strong bg-surface'
          }`}
        >
          {state === 'done' ? <Icon name="done" color="text-muted" size={14} /> : null}
        </View>
      </View>
      <View className={`flex-1 ${last ? '' : 'pb-3'}`}>
        <View
          accessible
          accessibilityLabel={words}
          className={beside ? 'flex-row flex-wrap items-baseline justify-between gap-x-3' : ''}
        >
          <Text
            className={`text-body-phone ${
              state === 'open'
                ? 'font-semibold text-text'
                : state === 'done'
                  ? 'font-medium text-text'
                  : 'text-text-muted'
            }`}
          >
            {title}
          </Text>
          {note === undefined ? null : (
            <Text className="text-body-phone text-text-muted">{note}</Text>
          )}
        </View>
        {children}
      </View>
    </View>
  );
}
