import type { ReactNode } from 'react';
import { chartScale, spread } from './chart-scale';
import { ICON_SIZE, OpenDownIcon } from './icons';
import { join } from './join';

/** A value of a chart with its words, such as "₹14.2 lakh". */
export interface ChartValue {
  value: number;
  text: string;
}

export interface ChartLine {
  name: string;
  /** One for each step; null where the record has no figure, which leaves a gap. */
  points: readonly (ChartValue | null)[];
}

/** The first three chart colours can be told apart in any order, colour-blind sight included. */
const COLOURS = [
  { stroke: 'stroke-chart-1', fill: 'bg-chart-1', edge: 'border-chart-1' },
  { stroke: 'stroke-chart-2', fill: 'bg-chart-2', edge: 'border-chart-2' },
  { stroke: 'stroke-chart-3', fill: 'bg-chart-3', edge: 'border-chart-3' },
] as const;
const BEFORE = {
  stroke: 'stroke-text-subtle',
  fill: 'bg-text-subtle',
  edge: 'border-text-subtle',
} as const;

/** Two names beside the lines stand at least this far apart: 20 px of the chart's 208. */
const NAME_GAP = 10;

const percent = (value: number) => `${value.toFixed(2)}%`;

/** The line through the points, broken where one is missing. */
function path(points: ChartLine['points'], x: (i: number) => number, y: (value: number) => number) {
  let pen = 'M';
  return points
    .map((point, i) => {
      if (point === null) {
        pen = 'M';
        return '';
      }
      const move = `${pen}${x(i).toFixed(2)} ${y(point.value).toFixed(2)}`;
      pen = 'L';
      return move;
    })
    .join('');
}

/**
 * One to three lines over time (docs/08-design-system.md §6). Each line is named beside its end, or
 * above a narrow chart, never by its colour alone; the period before is one grey dashed
 * line. It fills the width it is given: the drawing is stretched and the words are placed over it,
 * so it needs no script. `summary` says in words what it shows, the pointer brings up the figures
 * of a step, and the table behind the chart holds every figure for everybody.
 */
export function LineChart({
  caption,
  summary,
  steps,
  lines,
  before,
  tickText,
  stepLabel,
  tableLabel,
}: {
  /** What the chart is of; the table has it too. */
  caption: string;
  /** What it says, in a sentence with its figures. */
  summary: ReactNode;
  /** The names along the foot: "Jul", "Aug". */
  steps: readonly string[];
  lines: readonly [ChartLine, ChartLine?, ChartLine?];
  /** The same figures a period earlier, for a chart of one line. */
  before?: ChartLine;
  /** The words of a figure at the side: "₹20 lakh". */
  tickText: (value: number) => string;
  /** The heading over the steps in the table: "Month". */
  stepLabel: string;
  /** The words that open the table: "See the figures". */
  tableLabel: ReactNode;
}) {
  const drawn = [
    ...(before === undefined ? [] : [{ ...before, look: BEFORE, dashed: true }]),
    ...lines
      .filter((line) => line !== undefined)
      .map((line, i) => ({ ...line, look: COLOURS[i] ?? BEFORE, dashed: false })),
  ];
  const scale = chartScale(
    drawn.flatMap((line) => line.points.flatMap((point) => (point === null ? [] : [point.value]))),
  );
  const last = Math.max(steps.length - 1, 1);
  const x = (i: number) => (i / last) * 100;
  const y = (value: number) => 100 - scale.place(value);
  const names = spread(
    drawn.map((line) => y(line.points.findLast((point) => point !== null)?.value ?? 0)),
    NAME_GAP,
  );
  const swatch = (line: (typeof drawn)[number]) => (
    <span
      aria-hidden
      className={join('w-3.5 shrink-0 border-t-2', line.dashed && 'border-dashed', line.look.edge)}
    />
  );
  // Names along the foot, counted back from the last: six at most, and half as many on a narrow
  // chart, so that none runs into the next.
  const every = Math.ceil(steps.length / 6);
  const shown = (i: number) => {
    const back = last - i;
    if (back % every !== 0) return 'hidden';
    return steps.length > 4 && back % (every * 2) !== 0 && 'hidden @sm:inline';
  };

  return (
    <figure className="@container flex min-w-0 flex-col gap-3">
      <figcaption>
        <p className="font-semibold">{caption}</p>
        <p className="text-text-muted">{summary}</p>
      </figcaption>
      <ul
        aria-hidden
        className="text-text-muted text-body-dense flex flex-wrap gap-x-4 gap-y-1 @md:hidden"
      >
        {drawn.map((line) => (
          <li key={line.name} className="flex items-center gap-1.5">
            {swatch(line)}
            {line.name}
          </li>
        ))}
      </ul>
      <div aria-hidden className="text-text-muted text-caption flex">
        <div className="relative mr-2 h-52 shrink-0">
          {/* The longest words hold the column's width; the others are placed over it. */}
          <span className="invisible whitespace-nowrap tabular-nums">
            {scale.ticks.map(tickText).reduce((a, b) => (b.length > a.length ? b : a), '')}
          </span>
          {scale.ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2 whitespace-nowrap tabular-nums"
              style={{ top: percent(y(tick)) }}
            >
              {tickText(tick)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-52">
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible"
            >
              {scale.ticks.map((tick) => (
                <path
                  key={tick}
                  d={`M0 ${y(tick).toFixed(2)}H100`}
                  vectorEffect="non-scaling-stroke"
                  className={tick === 0 ? 'stroke-border-strong' : 'stroke-border'}
                />
              ))}
              {drawn.map((line) => (
                <path
                  key={line.name}
                  d={path(line.points, x, y)}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray={line.dashed ? '4 4' : undefined}
                  className={join('fill-none', line.look.stroke)}
                />
              ))}
            </svg>
            {steps.map((step, i) => (
              <span
                key={step}
                className="group absolute inset-y-0"
                style={{
                  left: percent(x(i) - 50 / last),
                  width: percent(100 / last),
                }}
              >
                <span className="bg-border-strong absolute inset-y-0 left-1/2 hidden w-px group-hover:block" />
                {drawn.map((line) => {
                  const point = line.points[i];
                  return point === null || point === undefined ? null : (
                    <span
                      key={line.name}
                      className={join(
                        'border-surface absolute left-1/2 size-2.5 -translate-1/2 rounded-full border-2 group-hover:block',
                        // A step alone between two gaps has no line, so its dot always shows.
                        line.points[i - 1] == null && line.points[i + 1] == null
                          ? 'block'
                          : 'hidden',
                        line.look.fill,
                      )}
                      style={{ top: percent(y(point.value)) }}
                    />
                  );
                })}
                <span
                  className={join(
                    'border-border-strong bg-surface text-text shadow-1 pointer-events-none absolute top-0 z-10 hidden min-w-40 rounded-lg border p-2.5 group-hover:block',
                    i > last / 2 ? 'right-1/2 mr-3' : 'left-1/2 ml-3',
                  )}
                >
                  <span className="block font-semibold">{step}</span>
                  {drawn.map((line) => (
                    <span key={line.name} className="mt-1 flex items-center gap-1.5">
                      {swatch(line)}
                      <span className="mr-auto whitespace-nowrap">{line.name}</span>
                      <span className="pl-3 whitespace-nowrap tabular-nums">
                        {line.points[i]?.text}
                      </span>
                    </span>
                  ))}
                </span>
              </span>
            ))}
          </div>
          <div className="relative mt-1.5 h-4">
            {steps.map((step, i) => (
              <span
                key={step}
                className={join(
                  'absolute whitespace-nowrap',
                  i === 0 ? '' : i === last ? '-translate-x-full' : '-translate-x-1/2',
                  shown(i),
                )}
                style={{ left: percent(x(i)) }}
              >
                {step}
              </span>
            ))}
          </div>
        </div>
        <div className="relative ml-2 h-52 hidden w-28 shrink-0 @md:block">
          {drawn.map((line, i) => (
            <span
              key={line.name}
              className="absolute left-0 flex w-full -translate-y-1/2 items-center gap-1.5"
              style={{ top: percent(names[i] ?? 0) }}
            >
              {swatch(line)}
              <span className="truncate">{line.name}</span>
            </span>
          ))}
        </div>
      </div>
      <details className="group">
        <summary className="text-accent-text max-md:min-h-control-phone flex w-fit cursor-pointer list-none items-center gap-1.5 font-medium [&::-webkit-details-marker]:hidden">
          {tableLabel}
          <OpenDownIcon
            aria-hidden
            className={join(
              ICON_SIZE.inline,
              'shrink-0 transition-transform group-open:rotate-180',
            )}
          />
        </summary>
        {/* With large text on a small phone its columns run past the edge: it scrolls, by keys too. */}
        <div role="region" aria-label={caption} tabIndex={0} className="relative overflow-x-auto">
          <table className="text-body-dense mt-2 w-full border-collapse">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr className="border-border text-text-muted text-caption border-b">
                <th scope="col" className="py-2 pr-3 text-left font-medium">
                  {stepLabel}
                </th>
                {drawn.map((line) => (
                  <th
                    key={line.name}
                    scope="col"
                    className="py-2 pl-3 text-right font-medium break-words"
                  >
                    {line.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {steps.map((step, i) => (
                <tr key={step} className="border-border border-b last:border-b-0">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    {step}
                  </th>
                  {drawn.map((line) => (
                    <td key={line.name} className="py-2 pl-3 text-right tabular-nums">
                      {line.points[i]?.text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
