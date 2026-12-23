import type { ReactNode } from 'react';
import { chartScale } from './chart-scale';
import { join } from './join';
import { EmptyChart, type ChartValue } from './empty-chart';

export interface ChartBar extends ChartValue {
  id: string;
  name: ReactNode;
  /** The same figure a period earlier: a thin grey bar under it, and its words. */
  before?: ChartValue;
}

const percent = (value: number) => `${value.toFixed(2)}%`;

/**
 * Figures against each other (docs/08-design-system.md §6): one line for each, its name, a bar and the
 * figure in words. The chart is itself the table, with the bars left out of what a screen reader
 * hears, so the two can never say different things. All the bars have one colour, since the names
 * tell them apart; a figure under nought goes to the left of the line.
 */
export function BarChart({
  caption,
  summary,
  nameLabel,
  valueLabel,
  bars,
  emptyText,
}: {
  caption: string;
  /** What it says, in a sentence with its figures. */
  summary: ReactNode;
  /** The two headings, for screen readers: "Village" and "Past due". */
  nameLabel: string;
  valueLabel: string;
  bars: readonly ChartBar[];
  /** The sentence for a chart with no bar in it, in place of the summary. */
  emptyText: ReactNode;
}) {
  const { place } = chartScale(
    bars.flatMap((bar) => (bar.before === undefined ? [bar.value] : [bar.value, bar.before.value])),
  );
  if (bars.length === 0) return <EmptyChart caption={caption}>{emptyText}</EmptyChart>;
  const nought = place(0);
  const stretch = (value: number) => ({
    left: percent(Math.min(place(value), nought)),
    width: percent(Math.abs(place(value) - nought)),
  });
  return (
    <figure className="@container flex min-w-0 flex-col gap-3">
      <figcaption>
        <p className="font-semibold">{caption}</p>
        <p className="text-text-muted">{summary}</p>
      </figcaption>
      {/* Fixed, so that a long name breaks in its third and the bars keep the rest. */}
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">{nameLabel}</th>
            <th scope="col">{valueLabel}</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.id}>
              <th scope="row" className="w-1/3 py-1.5 pr-3 text-left font-normal break-words">
                {bar.name}
              </th>
              <td className="py-1.5">
                <span className="flex flex-col gap-0.5 @md:flex-row @md:items-center @md:gap-3">
                  <span aria-hidden className="flex min-w-0 grow flex-col gap-0.5">
                    <span className="relative h-4">
                      <span
                        className={join(
                          'bg-chart-1 absolute inset-y-0 forced-color-adjust-none',
                          // A small figure is still seen; nought has no bar.
                          bar.value !== 0 && 'min-w-0.5',
                          bar.value < 0 ? 'rounded-l-sm' : 'rounded-r-sm',
                        )}
                        style={stretch(bar.value)}
                      />
                    </span>
                    {bar.before === undefined ? null : (
                      <span className="relative h-1">
                        <span
                          className="bg-text-subtle absolute inset-y-0 forced-color-adjust-none"
                          style={stretch(bar.before.value)}
                        />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 break-words @md:w-36 @md:text-right">
                    <span className="font-medium tabular-nums">{bar.text}</span>
                    {bar.before === undefined ? null : (
                      <span className="text-text-muted text-caption block tabular-nums">
                        {bar.before.text}
                      </span>
                    )}
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
