'use client';

import type { HeldTallySnapshotDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import type { SyntheticEvent } from 'react';
import { confirmTallySnapshot } from '../../actions/tally';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/**
 * Asks before a held Tally check is confirmed (`tally.snapshot.confirm`), once its records were
 * opened: how many records it marks removed, and how many payments that takes off their orders, as
 * the records' page counted them.
 */
export function ConfirmCheckDialog({
  check,
  paymentsUndone,
  returnFocusTo,
  onClose,
  onDone,
}: {
  check: HeldTallySnapshotDto;
  paymentsUndone: number;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: (marked: number) => void;
}) {
  const t = useTranslations('tallyChecks.confirmDialog');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(confirmTallySnapshot, check.snapshotId);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    run({ entityId: check.entityId, snapshotId: check.snapshotId }, (done) => {
      onDone(done.tombstoned);
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title', { company: check.tallyCompany })}</DialogTitle>
            <DialogDescription>
              {t('records', { count: check.wouldRemove })}{' '}
              {t('payments', { count: paymentsUndone })}
            </DialogDescription>
          </DialogHeader>
          <FailureMessage failure={failure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" variant="danger" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
