'use client';

import { Button, cn } from '@shakti/ui';
import { BackIcon, OpenIcon } from '@shakti/ui/icons';
import type { Route } from 'next';
import Link from 'next/link';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  daysLater,
  dayWithName,
  monthName,
  monthsLater,
  WEEKDAYS,
  weeksOf,
} from '../../screens/calendar-days';

/** What a day of the calendar says beside its number. */
export interface CalendarMark {
  /** The colour repeats the words; `off` is a day nobody works, `none` a day with nothing yet. */
  tone: 'none' | 'plain' | 'off' | 'good' | 'warning' | 'info' | 'danger';
  /** Under the number, where the calendar has room for it (`wide`): "Late", "09:24". */
  lines?: readonly string[];
  /** For a screen reader, after the day's name: "Late, came in at 09:48". */
  spoken: string;
}

const TONE = {
  none: 'border-border bg-surface',
  plain: 'border-transparent bg-surface-2',
  off: 'border-transparent bg-surface-2 text-text-muted',
  good: 'border-transparent bg-success-soft text-success',
  warning: 'border-transparent bg-warning-soft text-warning',
  info: 'border-transparent bg-info-soft text-info',
  danger: 'border-transparent bg-danger-soft text-danger',
} as const satisfies Record<CalendarMark['tone'], string>;

const MOVE: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

/**
 * One month as a table from Monday to Sunday. Given `onChoose`, each day is a button: one stop of
 * the Tab key, from which the arrow keys go to the others. It draws what it is told and keeps
 * nothing, so it stands on a page, in a form and in a dialog alike. `first` and `last` are the days
 * that may be chosen.
 */
export function MonthCalendar({
  month,
  label,
  marks = {},
  today,
  chosen,
  first,
  last,
  onChoose,
  wide = false,
}: {
  /** `2026-12`. */
  month: string;
  /** What the calendar is of, for screen readers. */
  label: string;
  marks?: Readonly<Record<string, CalendarMark>>;
  today?: string | undefined;
  /** The day chosen, or the first and the last of several. */
  chosen?: { from: string; to: string } | undefined;
  first?: string | undefined;
  last?: string | undefined;
  onChoose?: (day: string) => void;
  /** Room for a day's words under its number. */
  wide?: boolean;
}) {
  const table = useRef<HTMLTableElement>(null);
  const isChosen = (day: string) => chosen !== undefined && chosen.from <= day && day <= chosen.to;
  const mayChoose = (day: string) =>
    (first === undefined || first <= day) && (last === undefined || day <= last);
  const weeks = weeksOf(month);
  const open = weeks.flat().filter((day): day is string => day !== null && mayChoose(day));
  // The one day the Tab key stops at: the one the keyboard is on, or was last.
  const [reached, setReached] = useState<string>();
  const stop =
    open.find((day) => day === reached) ??
    open.find(isChosen) ??
    open.find((day) => day === today) ??
    (open.length > 0 ? open[0] : null);

  function move(event: KeyboardEvent, day: string) {
    const by = MOVE[event.key];
    if (by === undefined) return;
    event.preventDefault();
    table.current
      ?.querySelector<HTMLElement>(`button[data-day="${daysLater(day, by)}"]:enabled`)
      ?.focus();
  }

  return (
    <table ref={table} className="w-full table-fixed border-collapse">
      <caption className="sr-only">{label}</caption>
      <thead>
        <tr>
          {WEEKDAYS.map((day) => (
            <th
              key={day.short}
              scope="col"
              abbr={day.long}
              className={cn(
                'text-text-muted text-caption pb-1 font-medium',
                wide ? 'px-1.5 text-left' : 'text-center',
              )}
            >
              {day.short}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={week.find((day) => day !== null)}>
            {week.map((day, i) => {
              if (day === null) return <td key={WEEKDAYS[i]?.short} />;
              const mark = marks[day];
              const on = isChosen(day);
              const look = cn(
                'relative flex w-full rounded-md border tabular-nums',
                wide
                  ? 'text-caption max-md:px-0.75 h-16 min-w-0 flex-col items-start gap-0.5 px-1.5 py-1 text-left leading-tight'
                  : 'h-control max-md:h-control-phone items-center justify-center font-medium',
                wide && mark?.tone === 'off'
                  ? 'border-border bg-surface text-text-muted'
                  : TONE[mark?.tone ?? 'none'],
                !wide && mark === undefined && 'border-transparent',
                day === today && 'border-accent border-2',
                on && !wide && 'bg-accent text-accent-fg',
                on && wide && 'outline-accent outline-2 -outline-offset-2',
              );
              const spoken = [dayWithName(day, 'long'), mark?.spoken].filter(Boolean).join(', ');
              const words = (
                <>
                  <span className="sr-only">{spoken}</span>
                  <span
                    aria-hidden
                    className={cn(wide && 'text-text text-body-dense font-semibold')}
                  >
                    {Number(day.slice(8))}
                  </span>
                  {wide
                    ? mark?.lines?.map((line, at) => (
                        <span
                          key={line}
                          aria-hidden
                          // By the square's own width against the size of the text: a phone's day
                          // keeps the first word, a narrower one its number and its colour, and the
                          // day chosen says the rest in full.
                          className={cn(
                            'max-w-full',
                            at > 0 ? '@max-[5rem]:hidden' : '@max-[2.75rem]:hidden',
                          )}
                        >
                          {line}
                        </span>
                      ))
                    : null}
                </>
              );
              return (
                <td key={day} className="max-md:p-px p-0.5">
                  <div className={cn(wide && '@container')}>
                    {onChoose === undefined ? (
                      <span className={look} aria-current={day === today ? 'date' : undefined}>
                        {words}
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-day={day}
                        aria-pressed={on}
                        aria-current={day === today ? 'date' : undefined}
                        tabIndex={day === stop ? 0 : -1}
                        disabled={!mayChoose(day)}
                        className={cn(
                          look,
                          'enabled:hover:border-border-strong',
                          // A day to come that has something to say, as leave approved, is read.
                          !(wide && mark?.lines?.length) && 'disabled:opacity-50',
                        )}
                        onFocus={() => {
                          setReached(day);
                        }}
                        onKeyDown={(event) => {
                          move(event, day);
                        }}
                        onClick={() => {
                          onChoose(day);
                        }}
                      >
                        {words}
                      </button>
                    )}
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The month shown, by name between the way to the one before and the one after. The steps are links
 * where the month is part of the address (`href`), and buttons where a form keeps it (`onStep`).
 */
export function MonthSteps({
  month,
  first,
  last,
  words,
  level = 2,
  href,
  onStep,
}: {
  month: string;
  /** The first and the last month there is a way to. */
  first: string;
  last: string;
  words: { before: string; after: string };
  level?: 2 | 3;
} & (
  | { href: Readonly<Record<string, Route>>; onStep?: undefined }
  | { href?: undefined; onStep: (month: string) => void }
)) {
  const Heading = level === 2 ? 'h2' : 'h3';
  const step = (by: -1 | 1, label: string, icon: ReactNode) => {
    const to = monthsLater(month, by);
    const there = to >= first && to <= last;
    const target = href?.[to];
    if (there && target !== undefined) {
      return (
        <Button asChild variant="secondary" size="icon">
          <Link href={target} aria-label={`${label}, ${monthName(to)}`} scroll={false}>
            {icon}
          </Link>
        </Button>
      );
    }
    return (
      <Button
        variant="secondary"
        size="icon"
        aria-label={there ? `${label}, ${monthName(to)}` : label}
        disabled={!there}
        onClick={() => {
          onStep?.(to);
        }}
      >
        {icon}
      </Button>
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {step(-1, words.before, <BackIcon aria-hidden />)}
      <Heading aria-live="polite" className="text-h3 min-w-36 text-center">
        {monthName(month)}
      </Heading>
      {step(1, words.after, <OpenIcon aria-hidden />)}
    </div>
  );
}
