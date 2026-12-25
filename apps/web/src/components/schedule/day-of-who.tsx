'use client';

import type { BoardSlotDto, ScheduleBoardDto } from '@shakti/contracts';
import { Skeleton } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { scheduleBoard } from '../../actions/schedule';
import { formatDate } from '../../screens/format';
import { minutesInDay, weekdayOf } from '../../screens/schedule';
import { useQuery } from '../screens/use-command';
import { useAwayWords } from './use-away-words';
import type { Names } from './use-conflict-words';
import { useTimes, useVisitWords } from './use-visit-words';

interface Day {
  day: string;
  board: ScheduleBoardDto;
}

/**
 * Beside the form, the other visits of whoever is chosen on the day chosen, so that a time is not
 * picked blind.
 */
export function DayOfWho({
  entityId,
  who,
  name,
  day,
  except,
}: {
  entityId: number;
  /** `e:` or `c:` and an id. */
  who: string;
  name: string;
  day: string;
  /** The visit being moved. */
  except: string | undefined;
}) {
  const t = useTranslations('schedule.form');
  const { load } = useQuery<ScheduleBoardDto>();
  const [read, setRead] = useState<Day | undefined>();
  const [failed, setFailed] = useState<string | undefined>();
  useEffect(() => {
    load(
      () =>
        scheduleBoard({ entityId, firstDay: day, days: 1, view: 'engineer' }).then((answer) => {
          if (!answer.ok) setFailed(day);
          return answer;
        }),
      (board) => {
        setRead({ day, board });
      },
    );
  }, [load, entityId, day]);
  // Beside the form it is a help, not a step: when it cannot be read, the check still names a clash.
  if (failed === day) return null;
  const title = t('dayBeside', { who: name, day: `${weekdayOf(day)} ${formatDate(day)}` });
  return (
    <Section title={title}>
      {read?.day === day ? (
        <Busy board={read.board} day={day} who={who} except={except} />
      ) : (
        <Skeleton className="h-10 w-full" />
      )}
    </Section>
  );
}

function Busy({
  board,
  day,
  who,
  except,
}: {
  board: ScheduleBoardDto;
  day: string;
  who: string;
  except: string | undefined;
}) {
  const t = useTranslations('schedule.form');
  const words = useTranslations('schedule.board');
  const wordsOf = useVisitWords();
  const timesOf = useTimes();
  const awayWords = useAwayWords();
  const id = who.slice(2);
  const people = who.startsWith('e:')
    ? [id]
    : (board.crewMembers.find((crew) => crew.crewId === id)?.memberIds ?? []);
  const crews = new Set(
    board.crewMembers
      .filter((crew) => crew.memberIds.some((member) => people.includes(member)))
      .map((crew) => crew.crewId),
  );
  const theirs = (visit: BoardSlotDto) =>
    visit.crewId === null
      ? people.includes(visit.engineerId ?? '')
      : visit.crewId === id || crews.has(visit.crewId);
  const visits = board.slots.filter((visit) => visit.id !== except && theirs(visit));
  const away = board.away.filter(
    (one) => people.includes(one.personId) && minutesInDay(one, day) !== undefined,
  );
  const busy = board.busy.filter(
    (one) => people.includes(one.personId) && minutesInDay(one, day) !== undefined,
  );
  const holiday = board.holidays.find((one) => one.day === day);
  const names: Names = Object.fromEntries(
    [...board.people, ...board.rows].map((one) => [one.id, one.name]),
  );
  const whose = (personId: string) => (people.length > 1 ? `${names[personId] ?? ''}: ` : '');
  if (visits.length + away.length + busy.length === 0) {
    return (
      <>
        {holiday === undefined ? null : <p>{words('holiday', { name: holiday.name })}</p>}
        <p className="text-text-muted">{t('dayFree')}</p>
      </>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {holiday === undefined ? null : <li>{words('holiday', { name: holiday.name })}</li>}
      {away.map((one) => (
        <li key={one.id}>
          {whose(one.personId)}
          {awayWords.inDay(one, day)}
        </li>
      ))}
      {busy.map((one) => (
        <li key={`${one.personId}:${one.startsAt}`} className="flex min-w-0 flex-col">
          <span>
            {whose(one.personId)}
            {words('elsewhere')}
          </span>
          <span className="text-text-muted text-body-dense tabular-nums">
            {timesOf(one).times}
          </span>
        </li>
      ))}
      {visits.map((visit) => {
        const words = wordsOf(visit);
        return (
          <li key={visit.id} className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
            <span className="font-medium">{words.name}</span>
            <span className="text-text-muted text-body-dense tabular-nums">{words.times}</span>
          </li>
        );
      })}
    </ul>
  );
}
