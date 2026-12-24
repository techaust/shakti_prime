import type { ScheduleVisitDto } from '@shakti/contracts';
import { cn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { istDay } from '../../screens/ist';
import { istTime, visitHref } from '../../screens/schedule';
import { useAwayWords } from './use-away-words';
import type { Names } from './use-conflict-words';
import { useVisitStepName } from './use-visit-step-name';
import { useVisitName, useVisitWords } from './use-visit-words';

interface Line {
  key: string;
  at: string;
  title: ReactNode;
  detail: string | undefined;
  current?: boolean;
}

/** The day of whoever makes a visit, in order: the visit itself, their others and time away. */
export function DayList({ entityId, read }: { entityId: number; read: ScheduleVisitDto }) {
  const t = useTranslations('schedule');
  const nameOf = useVisitName();
  const workOf = useVisitStepName();
  const wordsOf = useVisitWords();
  const awayWords = useAwayWords();
  const { visit, people } = read;
  const names: Names = Object.fromEntries(people.map((person) => [person.id, person.name]));
  const crew = people.length > 1;
  /** Whose hour it is, said only where several people go. */
  const with_ = (words: string, ids: readonly string[]) =>
    crew
      ? t('agenda.workWho', {
          work: words,
          who: ids
            .map((id) => names[id] ?? '')
            .filter((name) => name !== '')
            .join(', '),
        })
      : words;
  const day = istDay(new Date(visit.startsAt));
  const times = (one: { startsAt: string; endsAt: string }) =>
    t('board.times', { from: istTime(one.startsAt), to: istTime(one.endsAt) });
  const lines: Line[] = [
    {
      key: visit.id,
      at: visit.startsAt,
      title: t('visit.thisVisit'),
      detail: wordsOf(visit).times,
      current: true,
    },
    ...read.day.map((one, i): Line => ({
      key: one.visit?.id ?? `busy-${String(i)}`,
      at: one.startsAt,
      title:
        one.visit === null ? (
          t('visit.otherVisit')
        ) : (
          <Link
            href={visitHref(entityId, one.visit.id)}
            className="text-accent-text hover:underline"
          >
            {nameOf(one.visit)}
          </Link>
        ),
      detail: with_(
        one.visit === null
          ? times(one)
          : t('agenda.workWho', {
              work: workOf({ ...one.visit, subsidyStage: null }),
              who: times(one),
            }),
        one.personIds,
      ),
    })),
    ...read.away.map((one): Line => ({
      key: one.id,
      at: one.startsAt,
      title: awayWords.inDay(one, day),
      detail: crew ? names[one.personId] : undefined,
    })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return (
    <ol className="flex flex-col">
      {lines.map((line) => (
        <li
          key={line.key}
          className={cn(
            'border-border flex min-w-0 gap-4 border-b py-3 last:border-b-0',
            line.current === true && 'font-semibold',
          )}
        >
          <span className="text-text-muted w-12 shrink-0 tabular-nums">
            {istDay(new Date(line.at)) < day ? '' : istTime(line.at)}
          </span>
          <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
            <span>{line.title}</span>
            {line.detail === undefined ? null : (
              <span className="text-text-muted font-normal">{line.detail}</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
