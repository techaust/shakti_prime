'use client';

import type { LinkedVoucherDto, ReconCandidateDto, ReconQueueItemDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useId, useState, type SyntheticEvent } from 'react';
import { searchReconTargets } from '../../actions/reconciliation';
import { formatRupees } from '../../screens/format';
import { ConfirmDialog } from '../screens/confirm-dialog';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useQuery, type CommandFailure } from '../screens/use-command';

/** What the two questions need of the running command and of the screen. */
interface Asking {
  pending: boolean;
  failure: CommandFailure | undefined;
  returnFocusTo: ReturnFocusTo;
  onConfirm: () => void;
  onClose: () => void;
}

/** A record as the questions name it, by its type and number. */
function useRecordName() {
  const t = useTranslations('reconciliation');
  return (v: Pick<ReconQueueItemDto, 'type' | 'voucherNo'>) =>
    `${t(`voucherType.${v.type}`)} ${v.voucherNo === '' ? t('noNumber') : v.voucherNo}`;
}

/** Asks before a record is linked to an order, suggested or found: which record, which order. */
export function LinkDialog({
  voucher,
  target,
  ...asking
}: { voucher: ReconQueueItemDto; target: ReconCandidateDto } & Asking) {
  const t = useTranslations('reconciliation');
  const common = useTranslations('common');
  const recordName = useRecordName();
  return (
    <ConfirmDialog
      title={t('linkDialog.title', { order: target.soNo })}
      submitLabel={t('linkDialog.submit')}
      cancelLabel={common('cancel')}
      closeLabel={common('close')}
      {...asking}
    >
      {t('linkDialog.intro', {
        record: recordName(voucher),
        amount: formatRupees(voucher.amount),
        hasParty: voucher.partyName === null ? 'no' : 'yes',
        party: voucher.partyName ?? '',
        order: target.soNo,
        customer: target.customerName ?? t('customerHidden'),
      })}{' '}
      {t('linkDialog.effect', { type: voucher.type })}
    </ConfirmDialog>
  );
}

/**
 * Asks before a record's link is undone: which payment, from which order, and what it takes back.
 * A link a colleague changed since is not undone, and the question says so.
 */
export function UnlinkDialog({
  voucher,
  failure,
  ...asking
}: { voucher: LinkedVoucherDto } & Asking) {
  const t = useTranslations('reconciliation');
  const common = useTranslations('common');
  const recordName = useRecordName();
  return (
    <ConfirmDialog
      title={t('unlinkDialog.title')}
      submitLabel={t('unlinkDialog.submit')}
      cancelLabel={common('cancel')}
      closeLabel={common('close')}
      danger
      failure={
        failure?.error === 'concurrent_change'
          ? { ...failure, error: 'reconciliation_link_changed' }
          : failure
      }
      {...asking}
    >
      {t('unlinkDialog.intro', {
        record: recordName(voucher),
        amount: formatRupees(voucher.amount),
        hasParty: voucher.partyName === null ? 'no' : 'yes',
        party: voucher.partyName ?? '',
        hasOrder: voucher.soNo === null ? 'no' : 'yes',
        order: voucher.soNo ?? '',
      })}{' '}
      {t('unlinkDialog.effect', { type: voucher.type, applied: formatRupees(voucher.applied) })}
    </ConfirmDialog>
  );
}

/**
 * Finds the order of a waiting record the platform did not suggest, by its number. Link there opens
 * the question about that order (`LinkDialog`).
 */
export function FindOrderDialog({
  entityId,
  voucher,
  returnFocusTo,
  onLink,
  onClose,
}: {
  entityId: number;
  voucher: ReconQueueItemDto;
  returnFocusTo: ReturnFocusTo;
  onLink: (target: ReconCandidateDto) => void;
  onClose: () => void;
}) {
  const t = useTranslations('reconciliation');
  const common = useTranslations('common');
  const id = useId();
  const search = useQuery<ReconCandidateDto[]>();
  const [found, setFound] = useState<ReconCandidateDto[] | undefined>();

  function find(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const number = formText(new FormData(e.currentTarget), 'number').trim();
    if (number === '') return;
    // The last search's orders are not this one's, even when this one cannot be answered.
    setFound(undefined);
    search.load(() => searchReconTargets({ entityId, number }), setFound);
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <DialogHeader>
          <DialogTitle>{t('findTitle')}</DialogTitle>
          <DialogDescription>
            {t('findIntro', {
              record: voucher.voucherNo === '' ? t('noNumber') : voucher.voucherNo,
              amount: formatRupees(voucher.amount),
            })}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={find} className="flex flex-col gap-4" noValidate>
          <Field
            id={`${id}-number`}
            label={t('findNumber')}
            helper={t('findHint')}
            actions={
              <Button type="submit" variant="secondary" pending={search.pending}>
                {t('find')}
              </Button>
            }
          >
            <Input name="number" maxLength={60} autoComplete="off" required />
          </Field>
        </form>
        <FailureMessage failure={search.failure} />
        {found === undefined ? null : found.length === 0 ? (
          <p className="text-sm text-text-muted">{t('findNone')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {found.map((c) => (
              <li key={`${c.refType}:${c.refId}`} className="flex flex-wrap items-center gap-2">
                <span data-dynamic>
                  {t('candidate', {
                    order: c.soNo,
                    customer: c.customerName ?? t('customerHidden'),
                    owed: formatRupees(c.owed),
                  })}
                </span>
                <Button
                  size="sm"
                  aria-label={t('linkLabel', { record: voucher.voucherNo, order: c.soNo })}
                  onClick={() => {
                    onLink(c);
                  }}
                >
                  {t('link')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
