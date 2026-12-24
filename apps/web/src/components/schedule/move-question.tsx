'use client';

import type { BoardSlotDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { moveSlot } from '../../actions/schedule';
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { istTime, weekdayOf, type SlotMove } from '../../screens/schedule';
import { ActQuestion } from '../projects/act-question';
import { useClashAtSave, withClashes } from './use-clash-at-save';
import type { Names } from './use-conflict-words';
import { useVisitName } from './use-visit-words';

/** The question a free drop asks: where to, when, with whom, and who is told. */
export function MoveQuestion({
  entityId,
  visit,
  to,
  names,
  crews,
  onClose,
  onMoved,
  returnFocusTo,
}: {
  entityId: number;
  visit: BoardSlotDto;
  to: SlotMove;
  names: Names;
  crews: Names;
  onClose: () => void;
  onMoved: () => void;
  returnFocusTo: () => readonly (HTMLElement | null | undefined)[];
}) {
  const t = useTranslations('schedule.drop');
  const someone = useTranslations('schedule')('someone');
  const name = useVisitName()(visit);
  const clash = useClashAtSave('schedule.form', names);
  const who = (to.engineerId === null ? crews[to.crewId ?? ''] : names[to.engineerId]) ?? someone;
  return (
    <ActQuestion
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      {...clash.question}
      action={moveSlot}
      input={(reason) => ({
        entityId,
        slotId: visit.id,
        ...to,
        ...clash.given(reason),
      })}
      title={t('title', {
        weekday: weekdayOf(istDay(new Date(to.startsAt))),
        date: formatDate(to.startsAt),
        time: istTime(to.startsAt),
        who,
      })}
      detail={withClashes(
        clash.clashes,
        t(visit.state === 'confirmed' ? 'booked' : 'kept', { name, who }),
      )}
      confirmLabel={t('submitMove')}
      done={t('done')}
      onDone={onMoved}
      returnFocusTo={returnFocusTo}
    />
  );
}
