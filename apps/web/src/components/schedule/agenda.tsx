import type { BoardSlotDto, ScheduleBoardDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import {
  dayOfMonth,
  istTime,
  awayKey,
  lastMinuteAway,
  minutesInDay,
  SLOT_STATE_TONE,
  visitHref,
  weekdayOf,
} from '../../screens/schedule';
import type { Names } from './use-conflict-words';
import { useTimes, useVisitWords } from './use-visit-words';
import { clashes } from './visit-card';

const AWAY = { leave: 'leaveUntil', training: 'trainingUntil', other: 'awayUntil' } as const;

/**
 * The schedule on a phone: its visits in the order of their hours, each opening its page, from
 * where it is moved. Nothing here is dragged, and nobody without a visit is listed.
 */
export function Agenda({
  entityId,
  board,
  days,
  names,
  crews,
}: {
  entityId: number;
  board: ScheduleBoardDto;
  days: readonly string[];
  names: Names;
  /** The crews by id. */
  crews: Names;
}) {
  const t = useTranslations('schedule.agenda');
  const words = useTranslations('schedule.board');
  const timesOf = useTimes();
  const week = days.length > 1;
  const rowIds = new Set(board.rows.map((row) => row.id));
  const shown = days.map((day) => ({
    day,
    visits: board.slots.filter((visit) => minutesInDay(visit, day) !== undefined),
  }));
  const away = board.away.filter((one) => rowIds.has(one.personId));
  const busy = board.busy.filter(
    (one) => rowIds.has(one.personId) && days.some((day) => minutesInDay(one, day) !== undefined),
  );
  // The bar above names the holiday of a single day.
  const holidays = week ? board.holidays.filter((one) => days.includes(one.day)) : [];
  const none = shown.every(({ visits }) => visits.length === 0);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {holidays.map((one) => (
        <p key={one.day} className="text-text-muted">
          {t('holidayOn', { day: formatDate(one.day), name: one.name })}
        </p>
      ))}
      {none ? <p className="text-text-muted">{t(week ? 'noneWeek' : 'none')}</p> : null}
      {shown.map(({ day, visits }) =>
        visits.length === 0 ? null : (
          <section key={day} aria-label={week ? undefined : t('label')} className="min-w-0">
            {week ? (
              <h2 className="text-h3">
                {words('announce.place', { name: weekdayOf(day), day: dayOfMonth(day) })}
              </h2>
            ) : null}
            <ul className="flex flex-col">
              {visits.map((visit) => (
                <AgendaVisit
                  key={visit.id}
                  entityId={entityId}
                  visit={visit}
                  day={day}
                  who={
                    (visit.engineerId === null
                      ? crews[visit.crewId ?? '']
                      : names[visit.engineerId]) ?? ''
                  }
                />
              ))}
            </ul>
          </section>
        ),
      )}
      {away.length + busy.length === 0 ? null : (
        <ul className="text-text-muted flex flex-col gap-1">
          {away.map((one) => {
            const last = lastMinuteAway(one.endsAt);
            const today = !week && istDay(new Date(last)) === days[0];
            return (
              <li key={awayKey(one)}>
                {t(one.asked ? 'askedAway' : AWAY[one.kind ?? 'other'], {
                  person: names[one.personId] ?? '',
                  end: today && istTime(last) !== '23:59' ? istTime(last) : formatDate(last),
                })}
              </li>
            );
          })}
          {busy.map((one) => (
            <li key={`${one.personId}:${one.startsAt}`}>
              {t('elsewhere', {
                person: names[one.personId] ?? '',
                times: week
                  ? `${formatDate(one.startsAt)} ${timesOf(one).times}`
                  : timesOf(one).times,
              })}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AgendaVisit({
  entityId,
  visit,
  day,
  who,
}: {
  entityId: number;
  visit: BoardSlotDto;
  /** The day it is listed under: a time of another day says which. */
  day: string;
  who: string;
}) {
  const t = useTranslations('schedule.agenda');
  const words = useVisitWords()(visit);
  const clash = clashes(visit);
  /** An hour, with its day in small above it when that is not the one it is listed under. */
  const time = (at: string) => {
    const on = istDay(new Date(at));
    return (
      <>
        {on === day ? null : (
          <span className="text-text-muted text-body-dense block font-normal whitespace-nowrap">
            {dayOfMonth(on)}{' '}
          </span>
        )}
        {istTime(at)}
      </>
    );
  };
  return (
    <li className="border-border border-b last:border-b-0">
      <Link
        href={visitHref(entityId, visit.id)}
        className="hover:bg-surface-2 min-h-control-phone -mx-2 flex items-center gap-3 rounded-md px-2 py-3"
      >
        <span className="flex w-11 shrink-0 flex-col tabular-nums">
          <span className="font-semibold">{time(visit.startsAt)}</span>
          <span className="text-text-muted text-body-dense">{time(visit.endsAt)}</span>
        </span>
        {/* With larger text the state goes under the name, which then keeps its words whole. */}
        <span className="flex min-w-0 grow flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex min-w-0 grow basis-40 flex-col [overflow-wrap:anywhere]">
            <span className="font-medium">{words.name}</span>
            <span className="text-text-muted">{t('workWho', { work: words.work, who })}</span>
          </span>
          <StatusBadge tone={clash ? 'danger' : SLOT_STATE_TONE[visit.state]}>
            {clash ? t('clash') : words.state}
          </StatusBadge>
        </span>
      </Link>
    </li>
  );
}
