'use client';

import { useDraggable, useDroppable } from '@dnd-kit/core';
import type {
  BoardAwayDto,
  BoardSlotDto,
  BusyElsewhereDto,
  ScheduleBoardDto,
  ScheduleRowDto,
} from '@shakti/contracts';
import { cn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import {
  awayKey,
  dayColumn,
  hoursShown,
  istTime,
  minutesInDay,
  type PlacedVisit,
} from '../../screens/schedule';
import { useAwayWords } from './use-away-words';
import type { Names } from './use-conflict-words';
import { useTimes } from './use-visit-words';
import { VisitCard } from './visit-card';

/** How high an hour stands, in rem, so that it grows with the text. */
const HOUR_REM = 3.5;
/** A visit under this many minutes has room for one line. */
const ONE_LINE_MIN = 45;

const high = (minutes: number): string => `${String((minutes / 60) * HOUR_REM)}rem`;

/** The time under the mouse while something is dragged over the day. */
export interface Ghost {
  rowId: string;
  /** Minutes from midnight in India. */
  from: number;
  to: number;
  label: string;
}

/** A person in the crew of a row, or the person whose row it is. */
const peopleOf = (row: ScheduleRowDto) => (row.kind === 'engineer' ? [row.id] : row.memberIds);

/**
 * The day by the hour (docs/runs/phase7/vs-visits.md, point 4): a column for each engineer or crew,
 * where a visit is as long as it takes. More columns than the page is wide slide under the hours,
 * and the names stay above them.
 */
export function DayColumns({
  entityId,
  board,
  day,
  now,
  names,
  ghost,
}: {
  entityId: number;
  board: ScheduleBoardDto;
  day: string;
  now: number;
  names: Names;
  ghost: Ghost | undefined;
}) {
  const t = useTranslations('schedule.board');
  const crewMembers = useMemo(
    () => new Map(board.crewMembers.map((crew) => [crew.crewId, crew.memberIds])),
    [board.crewMembers],
  );
  const { first, last } = useMemo(
    () => hoursShown([...board.slots, ...board.busy], day),
    [board.slots, board.busy, day],
  );
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const [from, to] = [first * 60, last * 60];
  const minute = minutesInDay(
    { startsAt: new Date(now).toISOString(), endsAt: new Date(now + 60_000).toISOString() },
    day,
  )?.from;
  const line = minute !== undefined && minute >= from && minute <= to ? minute : undefined;
  return (
    <div className="flex min-w-max">
      <div aria-hidden className="bg-surface sticky left-0 z-20 w-12 shrink-0">
        <div className="bg-surface sticky top-0 z-10 h-12" />
        <div className="relative">
          {hours.map((hour) => (
            <div
              key={hour}
              style={{ height: high(60) }}
              className="text-text-muted text-caption pr-2 text-right tabular-nums"
            >
              {/* The hour stands on its line; the first is kept under the names. */}
              <span className={cn('block', hour !== first && '-translate-y-1/2')}>
                {`${String(hour).padStart(2, '0')}:00`}
              </span>
            </div>
          ))}
          {line === undefined ? null : (
            <span
              data-dynamic
              style={{ top: high(line - from) }}
              className="bg-text text-surface text-caption absolute right-1 z-10 -translate-y-1/2 rounded-sm px-1 font-medium tabular-nums"
            >
              {istTime(new Date(now))}
            </span>
          )}
        </div>
      </div>
      {board.rows.map((row) => (
        <Column
          key={row.id}
          entityId={entityId}
          row={row}
          day={day}
          names={names}
          hours={hours.length}
          from={from}
          to={to}
          line={line}
          visits={dayColumn(board.slots, row, day, crewMembers)}
          away={board.away.filter((one) => peopleOf(row).includes(one.personId))}
          busy={board.busy.filter((one) => peopleOf(row).includes(one.personId))}
          ghost={ghost?.rowId === row.id ? ghost : undefined}
        />
      ))}
      {line === undefined ? null : (
        <p className="sr-only">{t('now', { time: istTime(new Date(now)) })}</p>
      )}
    </div>
  );
}

function Column({
  entityId,
  row,
  day,
  names,
  hours,
  from,
  to,
  line,
  visits,
  away,
  busy,
  ghost,
}: {
  entityId: number;
  row: ScheduleRowDto;
  day: string;
  names: Names;
  hours: number;
  /** The first and the last minute the day shows. */
  from: number;
  to: number;
  line: number | undefined;
  visits: readonly PlacedVisit<BoardSlotDto>[];
  away: readonly BoardAwayDto[];
  /** On visits of another company, whose hours alone are known. */
  busy: readonly BusyElsewhereDto[];
  ghost: Ghost | undefined;
}) {
  const t = useTranslations('schedule.board');
  const awayWords = useAwayWords();
  const timesOf = useTimes();
  const { setNodeRef } = useDroppable({ id: row.id });
  const count = t('visits', { count: visits.length });
  const spans = away.flatMap((one) => {
    const at = minutesInDay(one, day);
    if (at === undefined || at.to <= from || at.from >= to) return [];
    return [{ one, from: Math.max(at.from, from), to: Math.min(at.to, to) }];
  });
  const elsewhere = busy.flatMap((one) => {
    const at = minutesInDay(one, day);
    return at === undefined ? [] : [{ one, ...at }];
  });
  const allDay = spans.find((span) => !span.one.asked && span.from === from && span.to === to);
  /** Under the name: how many visits, or why there is none. */
  const has =
    row.kind === 'engineer' && allDay !== undefined && visits.length === 0
      ? awayWords.kind(allDay.one)
      : visits.length === 0 && elsewhere.length > 0
        ? t('elsewhere')
        : count;
  const place = (start: number, end: number): CSSProperties => ({
    top: high(Math.max(start, from) - from),
    height: high(Math.min(end, to) - Math.max(start, from)),
  });
  return (
    <section
      aria-label={t('columnName', { name: row.name, visits: has })}
      className="flex w-36 min-w-36 grow flex-col"
    >
      <div className="bg-surface border-border sticky top-0 z-10 h-12 border-b px-2">
        <h3 className="text-body truncate font-semibold" title={row.name}>
          {row.name}
        </h3>
        <p className="text-text-muted text-caption truncate">{has}</p>
      </div>
      <div
        ref={setNodeRef}
        data-row={row.id}
        style={{ height: high(hours * 60) }}
        className="border-border relative border-r"
      >
        {Array.from({ length: hours }, (_, i) => (
          <div
            key={i}
            aria-hidden
            style={{ height: high(60) }}
            className="border-border border-b"
          />
        ))}
        {spans.map((span) => (
          <p
            key={awayKey(span.one)}
            style={place(span.from, span.to)}
            className={cn(
              'text-text-muted text-body-dense border-border absolute inset-x-0 overflow-hidden border-b px-2 py-1',
              // Not decided yet, the hours are still theirs to be booked in.
              span.one.asked ? 'border-t border-dashed' : 'bg-surface-2',
            )}
          >
            {row.kind === 'engineer'
              ? awayWords.inDay(span.one, day)
              : t('personAway', {
                  person: names[span.one.personId] ?? '',
                  what: awayWords.inDay(span.one, day),
                })}
          </p>
        ))}
        {elsewhere.map((span) => (
          <p
            key={`${span.one.personId}:${span.one.startsAt}`}
            style={place(span.from, span.to)}
            className="bg-surface-2 text-text-muted text-caption border-border absolute inset-x-0 overflow-hidden border-y px-2 py-1 [overflow-wrap:anywhere]"
          >
            {row.kind === 'engineer'
              ? t('elsewhere')
              : t('personAway', {
                  person: names[span.one.personId] ?? '',
                  what: t('elsewhere'),
                })}
            <span className="block tabular-nums">{timesOf(span.one).times}</span>
          </p>
        ))}
        {line === undefined ? null : (
          <div
            aria-hidden
            data-dynamic
            style={{ top: high(line - from) }}
            className="border-text pointer-events-none absolute inset-x-0 z-5 border-t"
          />
        )}
        <ul>
          {visits.map((placed) => (
            <li
              key={placed.visit.id}
              className="absolute p-px px-1"
              style={{
                ...place(placed.from, placed.to),
                left: `${String((placed.lane / placed.lanes) * 100)}%`,
                width: `${String(100 / placed.lanes)}%`,
              }}
            >
              <Placed entityId={entityId} rowId={row.id} placed={placed} />
            </li>
          ))}
        </ul>
        {ghost === undefined ? null : (
          <div
            aria-hidden
            style={place(ghost.from, ghost.to)}
            className="border-accent bg-accent-soft/70 text-accent-text text-caption absolute inset-x-1 z-10 rounded-md border-2 border-dashed px-2 py-0.5 font-semibold tabular-nums"
          >
            {ghost.label}
          </div>
        )}
      </div>
    </section>
  );
}

function Placed({
  entityId,
  rowId,
  placed: { visit, how, from, to, lanes },
}: {
  entityId: number;
  rowId: string;
  placed: PlacedVisit<BoardSlotDto>;
}) {
  const card = {
    entityId,
    visit,
    on: 'day' as const,
    short: to - from < ONE_LINE_MIN,
    narrow: lanes > 1,
    className: 'h-full min-h-6',
  };
  if (how === 'member') return <VisitCard {...card} member />;
  return (
    <DragVisit id={`${rowId}|${visit.id}`} visit={visit}>
      {(drag) => <VisitCard {...card} {...drag} className={cn(card.className, drag.className)} />}
    </DragVisit>
  );
}

/** What the board's drag adds to a visit's card: nothing on one that is done or cancelled. */
export function DragVisit({
  id,
  visit,
  children,
}: {
  id: string;
  visit: BoardSlotDto;
  children: (drag: DragProps) => ReactNode;
}) {
  const open = visit.state === 'proposed' || visit.state === 'confirmed';
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id,
    data: { visit },
    disabled: !open,
  });
  if (!open) return children({ className: '' });
  return children({
    ...listeners,
    ref: setNodeRef,
    'aria-describedby': attributes['aria-describedby'],
    className: cn('md:cursor-grab', isDragging && 'opacity-50'),
  });
}

export interface DragProps extends Record<string, unknown> {
  className: string;
}
