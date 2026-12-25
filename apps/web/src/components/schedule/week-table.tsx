'use client';

import { useDroppable } from '@dnd-kit/core';
import type {
  BoardAwayDto,
  BoardSlotDto,
  BusyElsewhereDto,
  ScheduleBoardDto,
  ScheduleRowDto,
} from '@shakti/contracts';
import { cn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { istDay } from '../../screens/ist';
import { dayOfMonth, minutesInDay, slotInRow, weekdayOf } from '../../screens/schedule';
import { DragVisit } from './day-columns';
import { useAwayWords } from './use-away-words';
import { useTimes } from './use-visit-words';
import { VisitCard } from './visit-card';

/**
 * The week (docs/runs/phase7/vs-visits.md, point 7): a row for each engineer or crew and a column
 * for each day, so that who is where, free or away is seen at once.
 */
export function WeekTable({
  entityId,
  board,
  days,
  today,
}: {
  entityId: number;
  board: ScheduleBoardDto;
  days: readonly string[];
  today: string;
}) {
  const t = useTranslations('schedule.board');
  const holidays = new Map(board.holidays.map((one) => [one.day, one.name]));
  const crewMembers = useMemo(
    () => new Map(board.crewMembers.map((crew) => [crew.crewId, crew.memberIds])),
    [board.crewMembers],
  );
  return (
    // A computer's: a phone has the visits in order of time in its place (`agenda.tsx`).
    <div className="min-w-3xl">
      <table style={{ borderSpacing: 0 }} className="w-full table-fixed border-separate">
        <caption className="sr-only">{t('weekLabel')}</caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="bg-surface border-border text-body-dense text-text-muted sticky top-0 left-0 z-20 w-28 border-b py-2 pr-2 text-left font-semibold"
            >
              {t(board.view === 'engineer' ? 'engineer' : 'crew')}
            </th>
            {days.map((day) => {
              const name = `${weekdayOf(day).slice(0, 3)} ${dayOfMonth(day)}`;
              return (
                <th
                  key={day}
                  scope="col"
                  className={cn(
                    'bg-surface border-border text-body-dense sticky top-0 z-10 border-b px-2 py-2 text-left font-semibold',
                    day === today ? 'text-accent-text' : 'text-text-muted',
                  )}
                >
                  {day === today ? t('today', { day: name }) : name}
                  {holidays.has(day) ? (
                    <span className="text-caption block font-normal [overflow-wrap:anywhere]">
                      {t('holiday', { name: holidays.get(day) ?? '' })}
                    </span>
                  ) : null}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {board.rows.map((row) => (
            <tr key={row.id} className="align-top">
              <th
                scope="row"
                className="bg-surface border-border sticky left-0 z-5 border-b py-2.5 pr-2 text-left font-medium [overflow-wrap:anywhere]"
              >
                {row.name}
              </th>
              {days.map((day) => (
                <Cell
                  key={day}
                  entityId={entityId}
                  row={row}
                  day={day}
                  visits={board.slots.flatMap((visit) => {
                    const how = slotInRow(visit, row, crewMembers);
                    if (how === undefined || minutesInDay(visit, day) === undefined) return [];
                    // A visit over midnight is moved from the day it starts on.
                    const fixed = how === 'member' || istDay(new Date(visit.startsAt)) !== day;
                    return [{ visit, member: how === 'member', fixed }];
                  })}
                  away={board.away.filter(
                    (one) =>
                      (row.kind === 'engineer' ? [row.id] : row.memberIds).includes(one.personId) &&
                      minutesInDay(one, day) !== undefined,
                  )}
                  busy={board.busy.filter(
                    (one) =>
                      (row.kind === 'engineer' ? [row.id] : row.memberIds).includes(one.personId) &&
                      minutesInDay(one, day) !== undefined,
                  )}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({
  entityId,
  row,
  day,
  visits,
  away,
  busy,
}: {
  entityId: number;
  row: ScheduleRowDto;
  day: string;
  visits: readonly { visit: BoardSlotDto; member: boolean; fixed: boolean }[];
  away: readonly BoardAwayDto[];
  busy: readonly BusyElsewhereDto[];
}) {
  const t = useTranslations('schedule.board');
  const awayWords = useAwayWords();
  const timesOf = useTimes();
  const { setNodeRef, isOver } = useDroppable({ id: `${row.id}|${day}` });
  return (
    <td
      ref={setNodeRef}
      data-cell={`${row.id}|${day}`}
      className={cn(
        'border-border h-19 border-b border-l p-1',
        isOver && 'bg-accent-soft outline-accent -outline-offset-2 outline-2 outline-dashed',
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        {[...new Set(away.filter((one) => one.asked).map((one) => awayWords.kind(one)))].map(
          (words) => (
            <span
              key={words}
              className="border-border text-text-muted text-caption rounded-md border border-dashed px-2 py-1"
            >
              {words}
            </span>
          ),
        )}
        {[
          ...new Set([
            ...away.filter((one) => !one.asked).map((one) => awayWords.kind(one)),
            ...busy.map((one) => t('elsewhereAt', { times: timesOf(one).times })),
          ]),
        ].map((words) => (
          <span
            key={words}
            className="bg-surface-2 text-text-muted text-caption rounded-md px-2 py-1"
          >
            {words}
          </span>
        ))}
        {visits.map(({ visit, member, fixed }) =>
          fixed ? (
            <VisitCard key={visit.id} entityId={entityId} visit={visit} on="week" member={member} />
          ) : (
            <DragVisit key={visit.id} id={`${row.id}|${visit.id}`} visit={visit}>
              {(drag) => <VisitCard entityId={entityId} visit={visit} on="week" {...drag} />}
            </DragVisit>
          ),
        )}
      </div>
    </td>
  );
}
