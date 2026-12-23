import { useId, type ComponentProps, type ElementType, type ReactNode } from 'react';
import { placeMarks, placeOf } from './day-line-layout';
import { DoneIcon, NeedsYouIcon } from './icons';
import { join, roomForLinks } from './join';

export type DayMarkState = 'done' | 'next' | 'late';

/** One thing in the day. Its text, time and state are read out together, in that order. */
export interface DayMark {
  id: string;
  text: string;
  /** Minutes from midnight in India; left out for a thing that has a day and no hour. */
  from?: number;
  /** Left out when the record holds only when it starts. */
  to?: number;
  state: DayMarkState;
  /** The state in words: "Done", "To come", "Late". */
  stateText: string;
  /** The time in words: "11:00 to 12:30", or "All day". */
  timeText: string;
  /** The page of the thing; the mark is then a link. */
  href?: string;
}

/** One kind of work, or one person: a row of the line. */
export interface DayLane {
  id: string;
  name: string;
  items: readonly DayMark[];
  /** Said after the marks when there are others: "and 3 more", a link or words. */
  more?: ReactNode;
}

export interface DayLineProps {
  /** What the line shows, for screen readers: "Your day". */
  label: string;
  /** The first and the last minute of the line, from midnight. */
  from: number;
  to: number;
  /** The hours written along it. */
  hours: readonly { at: number; text: string }[];
  /** The present minute with its words, "Now 11:20"; left out on another day than today. */
  now?: { at: number; text: string };
  lanes: readonly DayLane[];
  /** The sentence for a day with nothing in it. */
  emptyText: ReactNode;
  /** The app's own link, for the marks that open a page; a plain one when left out. */
  linkAs?: ElementType<ComponentProps<'a'>>;
}

const LOOK = {
  done: 'bg-surface-3 text-text-muted',
  next: 'bg-accent-soft text-accent-text',
  late: 'bg-danger-soft text-danger',
} as const satisfies Record<DayMarkState, string>;

const DOT = {
  done: 'bg-border-strong',
  next: 'bg-accent',
  late: 'bg-danger',
} as const satisfies Record<DayMarkState, string>;

/** The sign beside the words of a mark, so that its colour is never alone. */
function StateIcon({ state }: { state: DayMarkState }) {
  if (state === 'next') return null;
  const Icon = state === 'done' ? DoneIcon : NeedsYouIcon;
  return <Icon aria-hidden className="size-3 shrink-0" />;
}

function isTimed(mark: DayMark): mark is DayMark & { from: number } {
  return mark.from !== undefined;
}

/** A row of the wide line is 36 px, with the mark 24 px tall in it. */
const ROW = 2.25;
const rem = (value: number) => `${String(value)}rem`;
const percent = (value: number) => `${value.toFixed(2)}%`;

/** The wide line: the hours along the top, a lane for each kind of work, the sun at the hour. */
function WideLine({ from, to, hours, now, lanes, linkAs: Link = 'a' }: DayLineProps) {
  const base = useId();
  const chip = (mark: DayMark) =>
    join(
      'text-caption flex h-6 min-w-0 items-center gap-1 rounded-md px-1.5 font-medium',
      LOOK[mark.state],
    );
  const words = (mark: DayMark) => (
    <>
      <StateIcon state={mark.state} />
      <span className="truncate">{mark.text}</span>
      <span className="sr-only">{`, ${mark.timeText}, ${mark.stateText}`}</span>
    </>
  );
  const body = (mark: DayMark) => {
    const look = { className: chip(mark), title: `${mark.text}, ${mark.timeText}` };
    return mark.href === undefined ? (
      <span {...look}>{words(mark)}</span>
    ) : (
      <Link href={mark.href} {...look} className={join(chip(mark), 'hover:underline')}>
        {words(mark)}
      </Link>
    );
  };
  return (
    <div className="relative hidden @2xl:block">
      {now === undefined ? null : <p className="sr-only">{now.text}</p>}
      <div aria-hidden className="grid grid-cols-[6.5rem_minmax(0,1fr)]">
        <div className="text-text-subtle text-caption relative col-start-2 h-10">
          {now === undefined ? null : (
            <span
              className="text-text absolute top-0 -translate-x-1/2 font-medium whitespace-nowrap"
              style={{
                left: `clamp(2.5rem, ${percent(placeOf(now.at, from, to))}, 100% - 2.5rem)`,
              }}
            >
              {now.text}
            </span>
          )}
          {hours.map((hour) => (
            <span
              key={hour.at}
              className={join(
                'absolute top-5 whitespace-nowrap tabular-nums',
                // The first and the last stay over the line instead of half past its end.
                hour.at > from && hour.at < to && '-translate-x-1/2',
                hour.at >= to && '-translate-x-full',
              )}
              style={{ left: percent(placeOf(hour.at, from, to)) }}
            >
              {hour.text}
            </span>
          ))}
        </div>
      </div>
      {/* Under the marks, so that it never runs through their words. */}
      {now === undefined ? null : (
        <div aria-hidden className="pointer-events-none absolute top-9 right-0 bottom-0 left-26">
          <span
            className="bg-sun absolute inset-y-0 w-0.5 -translate-x-1/2 forced-color-adjust-none"
            style={{ left: percent(placeOf(now.at, from, to)) }}
          >
            <span className="bg-sun ring-sun/25 absolute -top-1 left-1/2 size-3 -translate-x-1/2 rounded-full ring-4" />
          </span>
        </div>
      )}
      {lanes.map((lane) => {
        const { placed, rows } = placeMarks(lane.items.filter(isTimed), from, to);
        const allDay = lane.items.filter((mark) => !isTimed(mark));
        const id = `${base}-${lane.id}`;
        return (
          <div
            key={lane.id}
            className="border-border grid grid-cols-[6.5rem_minmax(0,1fr)] items-start border-b"
          >
            <p id={id} className="text-text-muted text-body-dense py-2 pr-2 break-words">
              {lane.name}
            </p>
            <div className="min-w-0">
              {allDay.length === 0 ? null : (
                <ul aria-labelledby={id} className="relative z-1 flex flex-wrap gap-1.5 pt-1.5">
                  {allDay.map((mark) => (
                    <li key={mark.id} className="max-w-full">
                      {body(mark)}
                    </li>
                  ))}
                </ul>
              )}
              {placed.length === 0 ? (
                <div className={allDay.length > 0 ? 'h-1.5' : 'h-9'} />
              ) : (
                <ul
                  aria-labelledby={id}
                  className="relative z-1"
                  style={{ height: rem(rows * ROW) }}
                >
                  {placed.map(({ item, row, left, width }) => (
                    <li
                      key={item.id}
                      className="absolute px-px"
                      style={{
                        top: rem(row * ROW + 0.375),
                        left: percent(left),
                        width: percent(width),
                      }}
                    >
                      {body(item)}
                    </li>
                  ))}
                </ul>
              )}
              {lane.more === undefined ? null : (
                <p className="text-text-muted text-caption pb-1.5">{lane.more}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The phone's line: every lane's marks in one list down the hours, with the sun between them. */
function TallLine({ now, lanes, linkAs: Link = 'a' }: DayLineProps) {
  const marks = lanes
    .flatMap((lane) => lane.items.map((mark) => ({ mark, lane })))
    .sort((a, b) => (a.mark.from ?? -1) - (b.mark.from ?? -1));
  // The sun stands before the first mark that starts after the present minute.
  const passed =
    now === undefined ? -1 : marks.filter(({ mark }) => (mark.from ?? -1) <= now.at).length;
  const sun =
    now === undefined ? null : (
      <li key="now" className="relative flex items-center gap-3 py-2">
        <span
          aria-hidden
          className="bg-sun ring-sun/25 z-1 mx-0.5 size-3 shrink-0 rounded-full ring-4 forced-color-adjust-none"
        />
        <span className="font-medium">{now.text}</span>
        <span aria-hidden className="bg-sun h-0.5 min-w-4 flex-1 forced-color-adjust-none" />
      </li>
    );
  return (
    <div className="flex flex-col gap-2 @2xl:hidden">
      <ol className="before:bg-border relative before:absolute before:inset-y-3 before:left-2 before:w-px before:-translate-x-1/2">
        {passed === 0 ? sun : null}
        {marks.map(({ mark, lane }, i) => {
          const words = (
            <>
              <span
                aria-hidden
                className={join(
                  'relative z-1 mx-1 mt-1.5 size-2 shrink-0 rounded-full forced-color-adjust-none',
                  DOT[mark.state],
                )}
              />
              <span className="min-w-0 flex-1">
                <span className="text-text-muted text-body-dense block tabular-nums">
                  {mark.timeText} · {lane.name}
                </span>
                <span
                  className={join(
                    'block font-medium break-words',
                    mark.href !== undefined &&
                      'text-accent-text underline-offset-4 group-hover:underline',
                  )}
                >
                  {mark.text}
                </span>
                <span
                  className={join(
                    'text-body-dense flex items-center gap-1',
                    mark.state === 'late' ? 'text-danger font-medium' : 'text-text-muted',
                  )}
                >
                  <StateIcon state={mark.state} />
                  {mark.stateText}
                </span>
              </span>
            </>
          );
          const row = 'flex items-start gap-3 py-2';
          return (
            <Row key={mark.id} after={i + 1 === passed ? sun : null}>
              {mark.href === undefined ? (
                <div className={row}>{words}</div>
              ) : (
                // The whole row is the link: its name alone would be too low for a finger.
                <Link href={mark.href} className={join('group', row)}>
                  {words}
                </Link>
              )}
            </Row>
          );
        })}
      </ol>
      {lanes
        .filter((lane) => lane.more !== undefined)
        .map((lane) => (
          <p key={lane.id} className={join('text-text-muted text-body-dense', roomForLinks)}>
            {lane.name}: {lane.more}
          </p>
        ))}
    </div>
  );
}

function Row({ after, children }: { after: ReactNode; children: ReactNode }) {
  return (
    <>
      <li>{children}</li>
      {after}
    </>
  );
}

/**
 * The day as a line (docs/08-design-system.md §6): what is done, what is late and what is to come,
 * with the sun at the present hour, the only place it stands. Where it has the room of a page it
 * runs sideways, a lane for each kind of work; on a phone it runs down the hours as one list. Both are plain
 * markup placed by numbers, so the server draws it with no script, and a mark that is a link takes
 * the keyboard's focus by itself.
 */
export function DayLine(props: DayLineProps) {
  const empty = props.lanes.every((lane) => lane.items.length === 0 && lane.more === undefined);
  return (
    <div role="group" aria-label={props.label} className="@container">
      {empty ? (
        <p className="text-text-muted">
          {props.now === undefined ? null : (
            <span className="text-text font-medium">{`${props.now.text}. `}</span>
          )}
          {props.emptyText}
        </p>
      ) : (
        <>
          <WideLine {...props} />
          <TallLine {...props} />
        </>
      )}
    </div>
  );
}
