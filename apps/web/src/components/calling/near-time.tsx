'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useSyncExternalStore, type ReactNode } from 'react';
import { formatDate, formatDateTime, formatTime } from '../../screens/format';
import { istDay } from '../../screens/ist';

const DAY_MS = 86_400_000;
const never = () => () => undefined;

/** Today in India by this browser's clock; nothing on the server, whose clock may stand elsewhere. */
export function useToday(): string | undefined {
  return useSyncExternalStore(
    never,
    () => istDay(new Date()),
    () => undefined,
  );
}

type Near = 'today' | 'tomorrow' | 'yesterday' | undefined;

/** Which of the days around today a moment falls on, in India. */
export function nearDay(at: Date, today: string | undefined): Near {
  if (today === undefined) return undefined;
  const day = istDay(at);
  const noon = Date.parse(`${today}T12:00:00Z`);
  if (day === today) return 'today';
  if (day === istDay(new Date(noon + DAY_MS))) return 'tomorrow';
  if (day === istDay(new Date(noon - DAY_MS))) return 'yesterday';
  return undefined;
}

/** A moment in words for a sentence: "tomorrow at 09:00", or its date and time. */
export function useNearTime(): (value: string) => string {
  const t = useTranslations('calling.near');
  const today = useToday();
  return useCallback(
    (value: string) => {
      const near = nearDay(new Date(value), today);
      return near === undefined
        ? formatDateTime(value)
        : t(near, { time: formatTime(new Date(value)) });
    },
    [t, today],
  );
}

/** A moment in a sentence, marked up as a time. */
export function NearTime({ value }: { value: string }) {
  const near = useNearTime();
  return <time dateTime={value}>{near(value)}</time>;
}

/** The values of a message that holds such a moment inside its sentence, as `momentValues` has. */
export function useNearMoment(): (value: string) => {
  when: string;
  time: (chunks: ReactNode) => ReactNode;
} {
  const near = useNearTime();
  return useCallback(
    (value: string) => ({
      when: near(value),
      time: (chunks) => <time dateTime={value}>{chunks}</time>,
    }),
    [near],
  );
}

/** A day in a narrow row: without its year, but where `year` asks for that of another year. */
export function shortDay(at: Date, today: string | undefined, year: boolean): string {
  const other = today !== undefined && istDay(at).slice(0, 4) !== today.slice(0, 4);
  return year && other ? formatDate(at) : formatDate(at).slice(0, 5);
}

/** A moment in a narrow row: the time of today, else the day alone (`shortDay()`). */
export function ShortTime({ value, year = false }: { value: string; year?: boolean }) {
  const t = useTranslations('calling.nearDay');
  const today = useToday();
  const near = nearDay(new Date(value), today);
  return (
    <time dateTime={value} className="whitespace-nowrap">
      {near === 'today'
        ? formatTime(new Date(value))
        : near === undefined
          ? shortDay(new Date(value), today, year)
          : t(near)}
    </time>
  );
}
