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
      due?: undefined;
      behindText?: undefined;
    }
  | {
      /** What is aimed at. The bar is full once it is met. */
      goal: number;
      /** Said once the goal is met: "Goal met". */
      metText: ReactNode;
      /**
       * Where the figure should be by now, which the bar marks. Say once near the bars what the mark
       * means: "The mark shows where a person should be today."
       */
      due?: number | undefined;
      /**
       * Said while the figure is under that mark: "Behind". How far under it is worth a word is the
       * caller's to say, so leave it out for less.
       */
      behindText?: ReactNode;
      limit?: undefined;
      overText?: undefined;
    }
);

/** How long each stretch of the bar is, in percent, and where the mark stands: the limit's, or `at`. */
export function limitBarLayout(values: readonly number[], against: number, at = against) {
  const parts = values.map((value) => Math.max(0, value));
  const total = parts.reduce((sum, value) => sum + value, 0);
  const end = Math.max(total, against);
  const share = (value: number) => (end <= 0 ? 0 : (Math.max(0, value) / end) * 100);
  return { parts: parts.map(share), total, mark: share(Math.min(at, end)) };
}

const percent = (value: number) => `${value.toFixed(2)}%`;
const PART = ['bg-chart-1', 'bg-chart-2'] as const;

const LOOK = {
  over: { text: 'text-danger', Sign: WentWrongIcon },
  met: { text: 'text-success', Sign: DoneIcon },
  behind: { text: 'text-warning', Sign: undefined },
} as const;

/** How the figure stands against its limit or its goal, and the caller's words for it. */
function standing(props: LimitBarProps, total: number) {
  if (props.limit !== undefined) {
    return total > props.limit ? { how: 'over' as const, words: props.overText } : undefined;
  }
  if (total >= props.goal) return { how: 'met' as const, words: props.metText };
  const { due = 0, behindText } = props;
  return total < due && Boolean(behindText)
    ? { how: 'behind' as const, words: behindText }
    : undefined;
}

/**
 * One figure against a limit or a goal (docs/08-design-system.md §6). The words say everything,
 * so the bar is left out of what a screen reader hears. Over a limit, the bar runs past a mark
 * and a sentence with a sign says so: the colour only repeats it. On the way to a goal a mark can
 * show where the figure should be by now. Where nobody has set a limit there is no bar: the caller
 * says so in a sentence.
 */
export function LimitBar(props: LimitBarProps) {
  const { label, text, value } = props;
  const parts = typeof value === 'number' ? undefined : value;
  const against = props.limit ?? props.goal;
  const layout = limitBarLayout(
    parts === undefined ? [value as number] : parts.map((part) => part.value),
    against,
    props.due,
  );
  const { how, words } = standing(props, layout.total) ?? {};
  const look = how === undefined ? undefined : LOOK[how];
  // Two parts keep the colours that name them: the sentence says how they stand together.
  const whole = parts === undefined && (how === 'met' ? 'bg-success' : how === 'behind' && PART[1]);
  return (
    <div className="@container flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="min-w-0 font-medium break-words">{label}</span>
        <span
          className="text-text-muted text-body-dense min-w-0 tabular-nums"
          // An amount broken between its digits reads as another one, so with large text in a small
          // place it gets smaller, by the bar's own width (`cqi`).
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
              className={join('shrink-0', whole === false ? PART[i] : whole)}
              style={{ width: percent(share) }}
            />
          ))}
          {how === 'over' ? (
            <span
              className="bg-danger absolute inset-y-0 right-0"
              style={{ left: percent(layout.mark) }}
            />
          ) : null}
        </div>
        {how === 'over' || (props.due ?? 0) > 0 ? (
          <span
            className="bg-text absolute inset-y-0 w-0.5 -translate-x-1/2"
            // Whole at either end of the bar too.
            style={{ left: `clamp(1px, ${percent(layout.mark)}, 100% - 1px)` }}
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
      {look === undefined ? null : (
        <p className={join('text-body-dense flex items-start gap-1 font-medium', look.text)}>
          {look.Sign === undefined ? null : (
            <look.Sign aria-hidden className={join(ICON_SIZE.inline, 'mt-px shrink-0')} />
          )}
          <span>{words}</span>
        </p>
      )}
    </div>
  );
}
