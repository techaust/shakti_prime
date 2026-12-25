'use client';

import type { BoardSlotDto, ScheduleConflictDto, ScheduleSlotDto } from '@shakti/contracts';
import type { ButtonProps } from '@shakti/ui';
import { CloseIcon, DateIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { cancelSlot, confirmSlot, doneSlot, moveSlot } from '../../actions/schedule';
import { formatDate, formatPhone } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { endWords, istTime, moveVisitHref, weekdayOf } from '../../screens/schedule';
import { ActButton, ActQuestion } from '../projects/act-question';
import { customerToBeCalled, CustomerToldLine, type CustomerTold } from '../projects/customer-told';
import { PageMore } from '../shell/page-more';
import { BookedToldLine } from './booked-told';
import { useClashAtSave, withClashes } from './use-clash-at-save';
import type { Names } from './use-conflict-words';
import { useVisitAsRead } from './use-visit-as-read';
import { useVisitName } from './use-visit-words';

/** The longest note a finished visit keeps, and the longest reason (`DoneSlotInput`, `CancelSlotInput`). */
const NOTE_MAX = 500;
const REASON_MAX = 300;

/** A visit with what its questions name. */
export interface ActedVisit {
  entityId: number;
  visit: Pick<
    BoardSlotDto,
    | 'id'
    | 'projectId'
    | 'state'
    | 'customerName'
    | 'village'
    | 'startsAt'
    | 'endsAt'
    | 'engineerId'
    | 'crewId'
  >;
  /** The engineer or the crew. */
  who: string;
}

/** The people who go, as a clash found when it is saved names them. */
interface Going {
  names: Names;
}

type Look = Pick<ButtonProps, 'size' | 'variant'>;

/** Confirm a time that is kept: the customer and whoever goes are then told. */
export function ConfirmVisit({
  entityId,
  visit,
  who,
  names,
  conflicts,
  ...look
}: ActedVisit &
  Going & {
    /** The clashes as they stand; the reason to go over them is then asked. */
    conflicts: readonly ScheduleConflictDto[];
  } & Look) {
  const t = useTranslations('schedule.visit');
  const nameOf = useVisitName();
  const clash = useClashAtSave('schedule.visit.confirm', names, conflicts);
  const read = useVisitAsRead(visit);
  const { startsAt, endsAt, engineerId, crewId } = read.seen;
  const told = read.othersGo
    ? undefined
    : t('confirm.detail', {
        who,
        day: formatDate(startsAt),
        from: istTime(startsAt),
        to: endWords(read.seen),
      });
  const clashes =
    clash.clashes === undefined ? undefined : t('confirm.clash', { clashes: clash.clashes });
  return (
    <ActButton<ScheduleSlotDto, Parameters<typeof confirmSlot>[0]>
      {...look}
      {...clash.question}
      onFailed={(failure) => {
        clash.question.onFailed(failure);
        read.onFailed(failure);
      }}
      changed={read.changed}
      action={confirmSlot}
      input={(reason) => ({
        entityId,
        slotId: visit.id,
        seen: { startsAt, endsAt, engineerId, crewId },
        ...clash.given(reason),
      })}
      title={t('confirm.title', { name: nameOf(visit) })}
      detail={
        <span className="flex flex-col gap-2">
          <span>{[clashes, told].filter((said) => said !== undefined).join(' ')}</span>
          <BookedToldLine entityId={entityId} projectId={visit.projectId} />
        </span>
      }
      confirmLabel={t('confirm.submit')}
      done={t('confirm.done')}
    >
      {t('confirmVisit')}
    </ActButton>
  );
}

/** Record that the visit took place, with a note when there is something to add. */
export function RecordDone({ entityId, visit, ...look }: Omit<ActedVisit, 'who'> & Look) {
  const t = useTranslations('schedule.visit');
  const nameOf = useVisitName();
  return (
    <ActButton<ScheduleSlotDto, Parameters<typeof doneSlot>[0]>
      {...look}
      action={doneSlot}
      input={(note) => ({ entityId, slotId: visit.id, note: note === '' ? null : note })}
      title={t('finish.title', { name: nameOf(visit) })}
      detail={t('finish.detail')}
      reason={{
        label: t('finish.note'),
        helper: t('finish.noteHelper'),
        missingText: '',
        required: false,
        maxLength: NOTE_MAX,
      }}
      confirmLabel={t('finish.submit')}
      done={t('finish.done')}
    >
      {t('recordDone')}
    </ActButton>
  );
}

/** What a move does: the clashes it goes over, and who is told of a visit that is booked. */
export function MoveDetail({
  entityId,
  visit,
  clashes,
  who,
}: {
  entityId: number;
  visit: Pick<BoardSlotDto, 'projectId' | 'state' | 'customerName' | 'village'>;
  clashes: string | undefined;
  /** Whoever goes once it is moved. */
  who: string;
}) {
  const t = useTranslations('schedule.drop');
  const name = useVisitName()(visit);
  const booked = visit.state === 'confirmed';
  return (
    <span className="flex flex-col gap-2">
      <span>{withClashes(clashes, t(booked ? 'booked' : 'kept', { name, who }))}</span>
      {booked ? <BookedToldLine entityId={entityId} projectId={visit.projectId} /> : null}
    </span>
  );
}

/** The way out of a clash: the first time everybody on the visit is free. */
export function MoveTo({
  entityId,
  visit,
  who,
  names,
  to,
  ...look
}: ActedVisit & Going & { to: { startsAt: string; endsAt: string } } & Look) {
  const t = useTranslations('schedule');
  const [day, time] = [istDay(new Date(to.startsAt)), istTime(to.startsAt)];
  const sameDay = day === istDay(new Date(visit.startsAt));
  const clash = useClashAtSave('schedule.form', names);
  const read = useVisitAsRead(visit);
  return (
    <ActButton<ScheduleSlotDto, Parameters<typeof moveSlot>[0]>
      {...look}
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
        engineerId: visit.engineerId,
        crewId: visit.crewId,
        ...to,
        seen: read.seen,
        ...clash.given(reason),
      })}
      title={t('drop.title', { weekday: weekdayOf(day), date: formatDate(day), time, who })}
      detail={
        <MoveDetail
          entityId={entityId}
          visit={{ ...visit, state: read.seen.state }}
          clashes={clash.clashes}
          who={who}
        />
      }
      confirmLabel={t('drop.submitMove')}
      done={t('drop.done')}
    >
      {sameDay
        ? t('visit.band.moveTo', { time })
        : t('visit.band.moveToDay', { day: formatDate(day), time })}
    </ActButton>
  );
}

/**
 * What becomes of the customer of a booked visit that is cancelled. One who asked not to be called
 * may be called once about their own visit, when WhatsApp does not tell them.
 */
function CustomerOfCancelled({
  entityId,
  visit,
  notToCall,
}: Pick<ActedVisit, 'entityId' | 'visit'> & { notToCall: string | undefined }) {
  const t = useTranslations('schedule.visit');
  const [told, setTold] = useState<CustomerTold>('reading');
  return (
    <>
      <CustomerToldLine
        entityId={entityId}
        projectId={visit.projectId}
        slotId={visit.id}
        onAnswer={setTold}
      />
      {notToCall !== undefined && customerToBeCalled(told) ? (
        <span>{t('noCallsButVisit', { phone: formatPhone(notToCall) })}</span>
      ) : null}
    </>
  );
}

/** More of a visit: move it, where the header holds no such button, and cancel it. */
export function VisitMore({
  entityId,
  visit,
  who,
  move,
  cancel,
  notToCall,
}: ActedVisit & {
  move: boolean;
  cancel: boolean;
  /** The customer's number, when they asked not to be called on it. */
  notToCall?: string | undefined;
}) {
  const t = useTranslations('schedule.visit');
  const nameOf = useVisitName();
  const place = useRef<HTMLSpanElement>(null);
  const [asking, setAsking] = useState(false);
  const name = nameOf(visit);
  const items: MoreItem[] = [];
  if (move) {
    items.push({
      id: 'move',
      label: t('moveVisit'),
      icon: <DateIcon />,
      href: moveVisitHref(entityId, visit.id),
    });
  }
  if (cancel) {
    items.push({
      id: 'cancel',
      label: t('cancelVisit'),
      icon: <CloseIcon />,
      serious: true,
      onSelect: () => {
        setAsking(true);
      },
    });
  }
  if (items.length === 0) return null;
  return (
    <span ref={place} className="contents">
      <PageMore label={t('more', { name })} items={items} />
      {asking ? (
        <CancelQuestion
          entityId={entityId}
          visit={visit}
          who={who}
          notToCall={notToCall}
          onClose={() => {
            setAsking(false);
          }}
          // The menu's item that opened the question has gone by then: back to the menu's button.
          returnFocusTo={() => [place.current?.querySelector('button')]}
        />
      ) : null}
    </span>
  );
}

/** The question before a cancel, mounted as it opens: a visit booked or moved since is told first. */
function CancelQuestion({
  entityId,
  visit,
  who,
  notToCall,
  onClose,
  returnFocusTo,
}: ActedVisit & {
  notToCall: string | undefined;
  onClose: () => void;
  returnFocusTo: () => readonly (HTMLElement | null | undefined)[];
}) {
  const t = useTranslations('schedule.visit');
  const name = useVisitName()(visit);
  const read = useVisitAsRead(visit);
  return (
    <ActQuestion<ScheduleSlotDto, Parameters<typeof cancelSlot>[0]>
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      returnFocusTo={returnFocusTo}
      onFailed={read.onFailed}
      changed={read.changed}
      action={cancelSlot}
      input={(reason) => ({ entityId, slotId: visit.id, reason, seen: read.seen })}
      title={t('cancel.title', { name })}
      detail={
        // What is told follows what was read last: a visit booked meanwhile is told to its people.
        read.seen.state !== 'confirmed' ? (
          t('cancel.kept')
        ) : (
          <span className="flex flex-col gap-2">
            {read.othersGo ? null : <span>{t('cancel.booked', { who })}</span>}
            <CustomerOfCancelled entityId={entityId} visit={visit} notToCall={notToCall} />
          </span>
        )
      }
      reason={{
        label: t('cancel.reason'),
        helper: t('cancel.reasonHelper'),
        missingText: t('cancel.reasonMissing'),
        required: true,
        maxLength: REASON_MAX,
      }}
      serious
      confirmLabel={t('cancel.submit')}
      done={t('cancel.done')}
    />
  );
}
