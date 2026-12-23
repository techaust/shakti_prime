import type { ReactNode } from 'react';
import { DoneIcon, ICON_SIZE, WentWrongIcon } from './icons';
import { join } from './join';

/** A share of the figure with a name of its own: what is owed, and the orders since. */
export interface LimitPart {
  id: string;
  name: ReactNode;
  value: number;
  /** Its value in words. */
  text: ReactNode;
}

export type LimitBarProps = {
  /** What is measured: "Credit used", "Calls made". */
  label: ReactNode;
  /** The figure and the limit in words: "₹4,20,000 of ₹5,00,000". */
  text: ReactNode;
  /** The figure whole, or its one or two parts, which the bar then names under itself. */
  value: number | readonly [LimitPart] | readonly [LimitPart, LimitPart];
} & (
  | {
      /** The most there may be. Past it the bar goes on beyond a mark, and the words say by how much. */
      limit: number;
      /** Said once the figure is over the limit: "Over by ₹20,000". */
      overText: ReactNode;
      goal?: undefined;
      metText?: undefined;
    }
  | {
      /** What is aimed at. The bar is full once it is met. */
      goal: number;
      /** Said once the goal is met: "Goal met". */
      metText: ReactNode;
      limit?: undefined;
      overText?: undefined;
    }
);

/** How long each stretch of the bar is, in percent, and where the mark of the limit stands. */
export function limitBarLayout(values: readonly number[], against: number) {
  const parts = values.map((value) => Math.max(0, value));
  const total = parts.reduce((sum, value) => sum + value, 0);
  const end = Math.max(total, against);
  const share = (value: number) => (end <= 0 ? 0 : (Math.max(0, value) / end) * 100);
  return { parts: parts.map(share), total, mark: share(against) };
}

const percent = (value: number) => `${value.toFixed(2)}%`;
// An amount broken between its digits reads as another one, so with large text in a small place
// it gets smaller, by the bar's own width (`cqi`).
const PART = ['bg-chart-1', 'bg-chart-2'] as const;

/**
 * One figure against a limit or a goal (docs/08-design-system.md §6). The words say everything,
 * so the bar is left out of what a screen reader hears. Over a limit, the bar runs past a mark
 * and a sentence with a sign says so: the colour only repeats it. Where nobody has set a limit
 * there is no bar: the caller says so in a sentence.
 */
export function LimitBar(props: LimitBarProps) {
  const { label, text, value } = props;
  const parts = typeof value === 'number' ? undefined : value;
  const against = props.limit ?? props.goal;
  const layout = limitBarLayout(
    parts === undefined ? [value as number] : parts.map((part) => part.value),
    against,
  );
  const over = props.limit !== undefined && layout.total > props.limit;
  const met = props.goal !== undefined && layout.total >= props.goal;
  return (
    <div className="@container flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="min-w-0 font-medium break-words">{label}</span>
        <span
          className="text-text-muted text-body-dense min-w-0 tabular-nums"
          style={{ fontSize: 'min(var(--font-body-dense-size), 13cqi)' }}
        >
          {text}
        </span>
      </div>
      <div aria-hidden className="relative forced-color-adjust-none py-0.5">
        <div className="bg-surface-3 relative flex h-2 gap-0.5 overflow-hidden rounded-full">
          {layout.parts.map((share, i) => (
            <span
              key={i}
              className={join('shrink-0', met ? 'bg-success' : PART[i])}
              style={{ width: percent(share) }}
            />
          ))}
          {over ? (
            <span
              className="bg-danger absolute inset-y-0 right-0"
              style={{ left: percent(layout.mark) }}
            />
          ) : null}
        </div>
        {over ? (
          <span
            className="bg-text absolute inset-y-0 w-0.5 -translate-x-1/2"
            style={{ left: percent(layout.mark) }}
          />
        ) : null}
      </div>
      {parts === undefined || parts.length < 2 ? null : (
        <ul
          className="text-body-dense flex flex-wrap gap-x-4 gap-y-0.5"
          style={{ fontSize: 'min(var(--font-body-dense-size), 11cqi)' }}
        >
          {parts.map((part, i) => (
            <li key={part.id} className="flex min-w-0 items-baseline gap-1.5">
              <span
                aria-hidden
                className={join('size-2 shrink-0 forced-color-adjust-none rounded-sm', PART[i])}
              />
              <span className="min-w-0 break-words">
                <span className="text-text-muted">{part.name}</span>{' '}
                <span className="whitespace-nowrap tabular-nums">{part.text}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {over || met ? (
        <p
          className={join(
            'text-body-dense flex items-start gap-1 font-medium',
            over ? 'text-danger' : 'text-success',
          )}
        >
          {over ? (
            <WentWrongIcon aria-hidden className={join(ICON_SIZE.inline, 'mt-px shrink-0')} />
          ) : (
            <DoneIcon aria-hidden className={join(ICON_SIZE.inline, 'mt-px shrink-0')} />
          )}
          <span>{over ? props.overText : props.metText}</span>
        </p>
      ) : null}
    </div>
  );
}
