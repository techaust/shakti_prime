import type { BoardSlotDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { istDay } from '../../screens/ist';
import { dayOfMonth, istTime } from '../../screens/schedule';
import { useVisitStepName } from './use-visit-step-name';

type Named = Pick<BoardSlotDto, 'customerName' | 'village'>;

/** "Suresh Jat, Chomu": the customer and the village, which lead everywhere. */
export function useVisitName(): (visit: Named) => string {
  const t = useTranslations('schedule');
  return ({ customerName, village }) => {
    const name = customerName ?? t('noCustomer');
    return village === null ? name : t('namePlace', { name, place: village });
  };
}

export interface VisitWords {
  /** The customer alone, the first line of a card. */
  customer: string;
  /** The customer and the village. */
  name: string;
  /** What the visit is for. */
  work: string;
  /** "09:30 to 11:00", with both days for a visit over midnight: "27-12 23:00 to 28-12 02:00". */
  times: string;
  /** When it starts, with its day for a visit over midnight. */
  from: string;
  state: string;
}

/** From when to when, in words; a time over midnight says both days, since either shows it. */
export function useTimes(): (
  time: Pick<BoardSlotDto, 'startsAt' | 'endsAt'>,
) => Pick<VisitWords, 'times' | 'from'> {
  const t = useTranslations('schedule.board');
  return ({ startsAt, endsAt }) => {
    const [from, to] = [istTime(startsAt), istTime(endsAt)];
    const [first, last] = [istDay(new Date(startsAt)), istDay(new Date(endsAt))];
    if (first === last) return { times: t('times', { from, to }), from };
    const [fromDay, toDay] = [dayOfMonth(first), dayOfMonth(last)];
    return {
      times: t('timesDays', { fromDay, from, toDay, to }),
      from: t('dayTime', { day: fromDay, time: from }),
    };
  };
}

/** A visit in the words the board, the week and the lists write it with. */
export function useVisitWords(): (visit: BoardSlotDto) => VisitWords {
  const t = useTranslations('schedule');
  const nameOf = useVisitName();
  const workOf = useVisitStepName();
  const timesOf = useTimes();
  return (visit) => ({
    customer: visit.customerName ?? t('noCustomer'),
    name: nameOf(visit),
    work: workOf(visit),
    ...timesOf(visit),
    state: t(`states.${visit.state}`),
  });
}
