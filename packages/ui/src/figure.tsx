import type { ReactNode } from 'react';
import { ICON_SIZE, LessThanBeforeIcon, MoreThanBeforeIcon } from './icons';
import { join, roomForLinks } from './join';

/** What a comparison means for the business: a rise in what is past due is worse. */
export type FigureSense = 'better' | 'worse' | 'same';

/** The figure against the period before, in words: "₹40,000 more than last month". */
export interface FigureComparison {
  text: ReactNode;
  sense: FigureSense;
  /** Which way the figure went, for the arrow; left out when it stayed as it was. */
  went?: 'up' | 'down';
}

const SENSE = {
  better: 'text-success',
  worse: 'text-danger',
  same: 'text-text-muted',
} as const satisfies Record<FigureSense, string>;

/**
 * One number a person steers by (docs/08-design-system.md §6): its name, the number, and either
 * how it compares or what to do about it. The type asks for one of the two, since a number with
 * neither tells nobody anything. The words and the arrow say it; the colour only repeats it.
 */
export type FigureProps = {
  label: ReactNode;
  value: ReactNode;
} & (
  | { comparison: FigureComparison; action?: undefined }
  | { action: ReactNode; comparison?: undefined }
);

export function Figure({ label, value, comparison, action }: FigureProps) {
  const Arrow = comparison?.went === 'down' ? LessThanBeforeIcon : MoreThanBeforeIcon;
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-text-muted text-body-dense">{label}</dt>
      {/* An amount broken between its digits reads as another one, so it gets smaller instead. */}
      <dd
        className="text-figure tracking-[-0.01em] whitespace-nowrap tabular-nums"
        style={{ fontSize: 'min(var(--font-figure-size), 12.5cqi)' }}
      >
        {value}
      </dd>
      <dd
        className={join(
          'text-body-dense min-w-0',
          comparison === undefined && roomForLinks,
          comparison !== undefined && 'flex items-start gap-1',
          comparison !== undefined && SENSE[comparison.sense],
        )}
      >
        {comparison === undefined ? (
          action
        ) : (
          <>
            {comparison.went === undefined ? null : (
              <Arrow aria-hidden className={join(ICON_SIZE.inline, 'mt-px shrink-0')} />
            )}
            <span className="min-w-0 break-words">{comparison.text}</span>
          </>
        )}
      </dd>
    </div>
  );
}

/**
 * Figures side by side, as many to a row as fit; on a phone, one under another. Each is a
 * container, by whose width its number knows when it has to be smaller, and wide enough for
 * thousands of crores at full size.
 */
export function Figures({ children }: { children: ReactNode }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-x-5 gap-y-6 [&>*]:@container">
      {children}
    </dl>
  );
}
