import type { BoardAwayDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { istTime, lastMinuteAway } from '../../screens/schedule';

const KIND = { leave: 'onLeave', training: 'inTraining', other: 'isAway' } as const;

type Away = Pick<BoardAwayDto, 'kind' | 'asked' | 'startsAt' | 'endsAt'>;

/** A time away in the words of the day it lies in: "On leave until 24-12-2026". */
export function useAwayWords(): {
  kind: (away: Pick<Away, 'kind' | 'asked'>) => string;
  inDay: (away: Away, day: string) => string;
} {
  const t = useTranslations('schedule.board');
  const kind = (away: Pick<Away, 'kind' | 'asked'>) =>
    t(away.asked ? 'askedAway' : KIND[away.kind ?? 'other']);
  return {
    kind,
    inDay: (away, day) => {
      const what = kind(away);
      const last = lastMinuteAway(away.endsAt);
      const endsToday = istDay(new Date(last)) === day;
      const startsToday = istDay(new Date(away.startsAt)) === day;
      const [start, end] = [istTime(away.startsAt), istTime(last)];
      if (!endsToday) return t('until', { what, end: formatDate(last) });
      // The whole day, or the rest of it: its end is the day's own.
      if (end === '23:59')
        return startsToday && start !== '00:00' ? t('from', { what, start }) : what;
      return startsToday && start !== '00:00'
        ? t('between', { what, start, end })
        : t('until', { what, end });
    },
  };
}
