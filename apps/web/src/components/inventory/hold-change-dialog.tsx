'use client';

import type { ExtendAuthority, HubDto, ReservationRowDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Select,
  Textarea,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { extendReservation, moveReservation, releaseReservation } from '../../actions/reservations';
import { formatDateTime } from '../../screens/format';
import { plainQuantity } from '../../screens/quotes';
import { useFieldFailure } from '../screens/failure';
import { SaveFailure } from '../screens/save-failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

export type HoldChange = 'extend' | 'release' | 'move';

/** The hold as the form names it. */
type Hold = Pick<ReservationRowDto, 'id' | 'entityId' | 'hubId' | 'itemName' | 'qty' | 'expiresAt'>;

export interface OpenHoldChange {
  change: HoldChange;
  row: Hold;
  returnFocusTo: ReturnFocusTo;
}

/** A reason a person gives: 3 to 300 characters, as the commands take it. */
function reasonProblem(reason: string): boolean {
  return reason.length < 3 || reason.length > 300;
}

/**
 * Extends a hold (once), moves it to another hub, or lets it go with a reason (H2), for the order's
 * page and the item's.
 */
export function ChangeDialog({
  open,
  hubs,
  extendAuthority,
  onClose,
  onDone,
}: {
  open: OpenHoldChange;
  hubs: readonly { id: string; name: string; kind: HubDto['kind']; archivedAt?: string | null }[];
  extendAuthority: ExtendAuthority | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useTranslations('holds.reservations');
  const common = useTranslations('common');
  const extend = useCommand(extendReservation);
  const release = useCommand(releaseReservation);
  const move = useCommand(moveReservation);
  const current = open.change === 'extend' ? extend : open.change === 'release' ? release : move;
  const { fieldError, formFailure } = useFieldFailure(current.failure, ['reason', 'hubId']);
  const [problem, setProblem] = useState<'reason' | 'hub' | undefined>();
  const { row } = open;
  const copy = {
    extend: { title: t('extendTitle'), intro: t('extendIntro'), submit: t('extendSubmit') },
    release: { title: t('releaseTitle'), intro: t('releaseIntro'), submit: t('releaseSubmit') },
    move: { title: t('moveTitle'), intro: t('moveIntro'), submit: t('moveSubmit') },
  }[open.change];
  const otherHubs = hubs.filter(
    (h) => h.id !== row.hubId && h.kind !== 'transit' && (h.archivedAt ?? null) === null,
  );

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (current.pending) return;
    const data = new FormData(e.currentTarget);
    const base = { entityId: row.entityId, reservationId: row.id };
    if (open.change === 'move') {
      const hubId = formText(data, 'hubId');
      if (hubId === '') {
        setProblem('hub');
        return;
      }
      setProblem(undefined);
      move.run({ ...base, hubId }, () => {
        onDone(t('moved'));
      });
      return;
    }
    const reason = formText(data, 'reason').trim();
    if (reasonProblem(reason)) {
      setProblem('reason');
      return;
    }
    setProblem(undefined);
    if (open.change === 'extend' && extendAuthority !== null) {
      extend.run({ ...base, authority: extendAuthority, reason }, () => {
        onDone(t('extendedToast'));
      });
    } else if (open.change === 'release') {
      release.run({ ...base, reason }, () => {
        onDone(t('released'));
      });
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={open.returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>
              {copy.intro}{' '}
              <span className="tabular-nums">
                {`${row.itemName} · ${plainQuantity(row.qty)} · `}
                <time dateTime={row.expiresAt}>{formatDateTime(row.expiresAt)}</time>
              </span>
            </DialogDescription>
          </DialogHeader>
          {open.change === 'move' ? (
            <Field
              id="reservation-hub"
              label={t('hub')}
              error={problem === 'hub' ? t('hubRequired') : fieldError('hubId')}
            >
              <Select name="hubId" defaultValue="">
                <option value="">{t('chooseHub')}</option>
                {otherHubs.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field
              id="reservation-reason"
              label={t('reason')}
              helper={t('reasonHelper')}
              error={problem === 'reason' ? t('reasonInvalid') : fieldError('reason')}
            >
              <Textarea name="reason" rows={3} maxLength={300} />
            </Field>
          )}
          <SaveFailure failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
            </Button>
            <Button
              type="submit"
              variant={open.change === 'release' ? 'danger' : 'primary'}
              pending={current.pending}
            >
              {copy.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
