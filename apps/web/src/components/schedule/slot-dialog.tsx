'use client';

import type {
  BoardSlotDto,
  ScheduleConflictDto,
  SeenAway,
  VisitCheckDto,
  VisitContactDto,
} from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  StatusBadge,
  Textarea,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState, type SyntheticEvent } from 'react';
import {
  cancelSlot,
  checkScheduleVisit,
  confirmSlot,
  doneSlot,
  visitContact,
} from '../../actions/schedule';
import { formatDate, formatPhone } from '../../screens/format';
import { projectHref } from '../../screens/projects';
import { istTime, seenAwayIn, SLOT_STATE_TONE } from '../../screens/schedule';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';
import { customerToBeCalled, CustomerToldLine, type CustomerTold } from '../projects/customer-told';
import { ConflictList } from './conflict-list';
import { useVisitStepName } from './use-visit-step-name';

type Asking = 'confirm' | 'cancel' | 'done' | undefined;

/**
 * One visit on the board: its project (a link to its page), step, customer with their number for a
 * person who may read it, place, time and who does it, its
 * conflicts as they stand, and what a scheduler may do with it: confirm a proposal (its conflicts
 * checked again, a reason asked to book over them), move it (the visit form, the keyboard's way to
 * every move a drag makes), cancel it with a reason, which says whether the customer of a booked
 * visit still to come is told, or record it done once it has started.
 */
export function SlotDialog({
  slot,
  entityId,
  assigneeName,
  now,
  nameOf,
  onMove,
  onClose,
  onDone,
}: {
  slot: BoardSlotDto;
  entityId: number;
  assigneeName: string;
  /** The time the board was read, to tell a visit that has started. */
  now: string;
  nameOf: (personId: string) => string;
  onMove: () => void;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useTranslations('schedule.slot');
  const states = useTranslations('schedule.states');
  const common = useTranslations('common');
  const stepName = useVisitStepName();
  const [asking, setAsking] = useState<Asking>();
  const [conflicts, setConflicts] = useState<ScheduleConflictDto[] | undefined>();
  const [reasonMissing, setReasonMissing] = useState(false);
  const check = useQuery<VisitCheckDto>();
  // Undefined while it is read; null for a person who may not read the customer.
  const [contact, setContact] = useState<VisitContactDto | undefined>();
  // Whether WhatsApp tells the customer of the visit being cancelled, once it is known.
  const [told, setTold] = useState<CustomerTold>('reading');
  const { load: loadContact, failure: contactFailure } = useQuery<VisitContactDto>();
  useEffect(() => {
    loadContact(() => visitContact({ entityId, projectId: slot.projectId }), setContact);
  }, [loadContact, entityId, slot.projectId]);
  const confirm = useCommand(confirmSlot);
  const cancel = useCommand(cancelSlot);
  const done = useCommand(doneSlot);
  const failing = asking === 'cancel' ? cancel : asking === 'done' ? done : confirm;
  const { fieldError, formFailure } = useFieldFailure(failing.failure, [
    'reason',
    'overrideReason',
    'note',
  ]);
  const ref = { entityId, slotId: slot.id };
  const open = slot.state === 'proposed' || slot.state === 'confirmed';
  const started = Date.parse(slot.startsAt) <= Date.parse(now);

  const tellsOfCancel = asking === 'cancel' && slot.state === 'confirmed' && !started;
  // A customer who asked not to be called may still be called about their own cancelled visit.
  const callAboutVisit = tellsOfCancel && customerToBeCalled(told);

  /** Books the visit, or shows what else the save found: approved leave the check does not name. */
  function book(over?: { overrideReason: string; seenAway: SeenAway[] }) {
    confirm.run(
      { ...ref, ...over },
      () => {
        onDone(t('confirmed'));
      },
      {
        onFailed: (failure) => {
          if (failure.conflicts !== undefined) setConflicts(failure.conflicts);
        },
      },
    );
  }

  function startConfirm() {
    setAsking('confirm');
    check.load(
      () =>
        checkScheduleVisit({
          entityId,
          slotId: slot.id,
          projectId: slot.projectId,
          engineerId: slot.engineerId,
          crewId: slot.crewId,
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
        }),
      (answer) => {
        setConflicts(answer.conflicts);
        if (answer.conflicts.length === 0) book();
      },
    );
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = formText(new FormData(e.currentTarget), 'text');
    if (asking === 'done') {
      done.run({ ...ref, note: text === '' ? null : text }, () => {
        onDone(t('recordedDone'));
      });
      return;
    }
    if (text === '') {
      setReasonMissing(true);
      return;
    }
    setReasonMissing(false);
    if (asking === 'cancel') {
      cancel.run({ ...ref, reason: text }, () => {
        onDone(t('cancelled'));
      });
    } else {
      book({ overrideReason: text, seenAway: seenAwayIn(conflicts) });
    }
  }

  const step = stepName(slot);
  const asksText = asking === 'cancel' || asking === 'done' || (conflicts?.length ?? 0) > 0;
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title', { projectNo: slot.projectNo, step })}</DialogTitle>
            <DialogDescription>
              {t('when', {
                day: formatDate(slot.startsAt),
                from: istTime(slot.startsAt),
                to: istTime(slot.endsAt),
              })}
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-text-muted">{t('project')}</dt>
            <dd>
              <Link
                href={projectHref(entityId, slot.projectId)}
                className="text-accent-text hover:underline"
              >
                {slot.projectNo}
              </Link>
            </dd>
            <dt className="text-text-muted">{t('who')}</dt>
            <dd>{assigneeName}</dd>
            <dt className="text-text-muted">{t('customer')}</dt>
            <dd>{slot.customerName ?? t('noCustomer')}</dd>
            {contact === null || contactFailure !== undefined ? null : (
              <>
                <dt className="text-text-muted">{t('phone')}</dt>
                <dd className="tabular-nums">
                  {contact?.phone?.name == null ? null : (
                    // Whose number it is, over it: who asked, the customer standing above.
                    <span className="block">{contact.phone.name}</span>
                  )}
                  {contact === undefined ? (
                    t('phoneLoading')
                  ) : contact.phone === null ? (
                    t('noPhone')
                  ) : contact.phone.mayCall ? (
                    <a
                      href={`tel:${contact.phone.e164}`}
                      className="text-accent-text hover:underline"
                    >
                      {formatPhone(contact.phone.e164)}
                    </a>
                  ) : (
                    t(callAboutVisit ? 'noCallsButVisit' : 'noCalls', {
                      phone: formatPhone(contact.phone.e164),
                    })
                  )}
                  {contact?.phone?.askerUnknown === true ? (
                    <span className="text-text-muted block">{t('askerUnknown')}</span>
                  ) : null}
                </dd>
              </>
            )}
            <dt className="text-text-muted">{t('village')}</dt>
            <dd>{slot.village ?? t('noVillage')}</dd>
            <dt className="text-text-muted">{t('status')}</dt>
            <dd>
              <StatusBadge tone={SLOT_STATE_TONE[slot.state]}>{states(slot.state)}</StatusBadge>
            </dd>
            {slot.byAssistant ? (
              <>
                <dt className="text-text-muted">{t('proposedBy')}</dt>
                <dd>{t('byAssistant')}</dd>
              </>
            ) : null}
            {slot.byOrchestrator ? (
              <>
                <dt className="text-text-muted">{t('proposedBy')}</dt>
                <dd>{t('byOrchestrator')}</dd>
              </>
            ) : null}
            {slot.travelMin === null ? null : (
              <>
                <dt className="text-text-muted">{t('travel')}</dt>
                <dd>{t('travelMinutes', { minutes: slot.travelMin })}</dd>
              </>
            )}
            {slot.overrideReason === null ? null : (
              <>
                <dt className="text-text-muted">{t('overrideReason')}</dt>
                <dd>{slot.overrideReason}</dd>
              </>
            )}
          </dl>
          <ConflictList conflicts={conflicts ?? slot.conflicts} nameOf={nameOf} />
          {tellsOfCancel ? (
            <CustomerToldLine
              entityId={entityId}
              projectId={slot.projectId}
              slotId={slot.id}
              onAnswer={setTold}
            />
          ) : null}
          {asksText ? (
            <Field
              id="slot-text"
              label={
                asking === 'cancel'
                  ? t('cancelReason')
                  : asking === 'done'
                    ? t('doneNote')
                    : t('overrideLabel')
              }
              helper={asking === 'done' ? t('doneNoteHelper') : undefined}
              error={
                reasonMissing
                  ? t('reasonMissing')
                  : (fieldError('reason') ?? fieldError('overrideReason') ?? fieldError('note'))
              }
            >
              <Textarea
                name="text"
                rows={3}
                maxLength={asking === 'done' ? 500 : 300}
                onChange={() => {
                  setReasonMissing(false);
                }}
              />
            </Field>
          ) : null}
          <FailureMessage failure={contactFailure} />
          <FailureMessage failure={check.failure} />
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            {asksText ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setAsking(undefined);
                    setConflicts(undefined);
                  }}
                >
                  {t('back')}
                </Button>
                <Button type="submit" pending={failing.pending}>
                  {asking === 'cancel'
                    ? t('cancelSubmit')
                    : asking === 'done'
                      ? t('doneSubmit')
                      : t('confirmAnyway')}
                </Button>
              </>
            ) : (
              <>
                {open ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setTold('reading');
                      setAsking('cancel');
                    }}
                  >
                    {t('cancelVisit')}
                  </Button>
                ) : null}
                {open ? (
                  <Button variant="secondary" onClick={onMove}>
                    {t('moveVisit')}
                  </Button>
                ) : null}
                {slot.state === 'confirmed' && started ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setAsking('done');
                    }}
                  >
                    {t('recordDone')}
                  </Button>
                ) : null}
                {slot.state === 'proposed' ? (
                  <Button pending={check.pending || confirm.pending} onClick={startConfirm}>
                    {t('confirmVisit')}
                  </Button>
                ) : null}
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
