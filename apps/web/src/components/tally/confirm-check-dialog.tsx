'use client';

import type { HeldTallySnapshotDto, HeldTallyVoucherPageDto } from '@shakti/contracts';
import type { ReturnFocusTo } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { confirmTallySnapshot } from '../../actions/tally';
import { ConfirmDialog } from '../screens/confirm-dialog';
import { useCommand } from '../screens/use-command';

/**
 * Asks before a held Tally check is confirmed (`tally.snapshot.confirm`), once its records were
 * opened: how many records it marks removed, and how many payments that takes off their orders, as
 * they stood when the question was opened.
 */
export function ConfirmCheckDialog({
  check,
  counts,
  returnFocusTo,
  onClose,
  onDone,
}: {
  check: HeldTallySnapshotDto;
  counts: Pick<HeldTallyVoucherPageDto, 'recordsMarked' | 'paymentsUndone'>;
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
      {t('records', { count: counts.recordsMarked })}{' '}
      {t('payments', { count: counts.paymentsUndone })}
    </ConfirmDialog>
  );
}
