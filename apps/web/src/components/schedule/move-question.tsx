'use client';

import type { BoardSlotDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { moveSlot } from '../../actions/schedule';
import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { istTime, weekdayOf, type SlotMove } from '../../screens/schedule';
import { ActQuestion } from '../projects/act-question';
import { useClashAtSave } from './use-clash-at-save';
import type { Names } from './use-conflict-words';
import { useVisitAsRead } from './use-visit-as-read';
import { MoveDetail } from './visit-acts';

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
  const clash = useClashAtSave('schedule.form', names);
  const read = useVisitAsRead(visit, { names, crews });
  const who = (to.engineerId === null ? crews[to.crewId ?? ''] : names[to.engineerId]) ?? someone;
  return (
    <ActQuestion
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      {...clash.question}
      onFailed={(failure) => {
        clash.question.onFailed(failure);
        read.onFailed(failure);
      }}
      changed={read.changed}
      action={moveSlot}
      input={(reason) => ({
        entityId,
        slotId: visit.id,
        ...to,
        seen: read.seen,
        ...clash.given(reason),
      })}
      title={t('title', {
        weekday: weekdayOf(istDay(new Date(to.startsAt))),
        date: formatDate(to.startsAt),
        time: istTime(to.startsAt),
        who,
      })}
      detail={
        <MoveDetail
          entityId={entityId}
          visit={{ ...visit, state: read.seen.state }}
          clashes={clash.clashes}
          who={who}
        />
      }
      confirmLabel={t('submitMove')}
      done={t('done')}
      onDone={onMoved}
      returnFocusTo={returnFocusTo}
    />
  );
}
