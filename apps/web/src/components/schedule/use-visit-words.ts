import type { BoardSlotDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { istTime } from '../../screens/schedule';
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
  /** "09:30 to 11:00". */
  times: string;
  state: string;
}

/** A visit in the words the board, the week and the lists write it with. */
export function useVisitWords(): (visit: BoardSlotDto) => VisitWords {
  const t = useTranslations('schedule');
  const nameOf = useVisitName();
  const workOf = useVisitStepName();
  return (visit) => ({
    customer: visit.customerName ?? t('noCustomer'),
    name: nameOf(visit),
    work: workOf(visit),
    times: t('board.times', { from: istTime(visit.startsAt), to: istTime(visit.endsAt) }),
    state: t(`states.${visit.state}`),
  });
}
