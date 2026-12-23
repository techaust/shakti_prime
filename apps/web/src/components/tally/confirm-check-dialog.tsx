'use client';

import type { HeldTallySnapshotDto } from '@shakti/contracts';
import type { ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { confirmTallySnapshot } from '../../actions/tally';
import { ConfirmDialog } from '../screens/confirm-dialog';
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

  return (
    <ConfirmDialog
      title={t('title', { company: check.tallyCompany })}
      submitLabel={t('submit')}
      cancelLabel={common('cancel')}
      closeLabel={common('close')}
      danger
      pending={pending}
      failure={failure}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        run({ entityId: check.entityId, snapshotId: check.snapshotId }, (done) => {
          onDone(done.tombstoned);
        });
      }}
      onClose={onClose}
    >
      {t('records', { count: check.wouldRemove })} {t('payments', { count: paymentsUndone })}
    </ConfirmDialog>
  );
}
