'use client';

import type {
  ExpenseApprovalClaimDto,
  ExpenseReimbursementDto,
  ExpenseReimbursementPreviewDto,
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
  Textarea,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { reimburseExpenses, rejectExpenseClaim } from '../../actions/expense-approval';
import {
  EXPENSE_REJECTION_REASON_MAX,
  EXPENSE_REJECTION_REASON_MIN,
} from '../../screens/contract-values';
import { formatCount, formatRupees } from '../../screens/format';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

function Frame({
  returnFocusTo,
  onClose,
  children,
}: {
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Reject a whole claim (FN5, `finance.expense.claim.reject`) with the reason the person reads on My
 * expenses. A rejected claim is final: the person makes a new one.
 */
export function RejectClaimDialog({
  claim,
  returnFocusTo,
  onClose,
  onDone,
}: {
  claim: ExpenseApprovalClaimDto;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('finance.expenses.rejectDialog');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(rejectExpenseClaim);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);
  const [problem, setProblem] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const reason = formText(new FormData(e.currentTarget), 'reason').trim();
    if (
      reason.length < EXPENSE_REJECTION_REASON_MIN ||
      reason.length > EXPENSE_REJECTION_REASON_MAX
    ) {
      setProblem(true);
      return;
    }
    setProblem(false);
    run({ id: claim.id, entityId: claim.entityId, reason }, onDone);
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('intro', { person: claim.person })}</DialogDescription>
        </DialogHeader>
        <Field
          id="expense-reject-reason"
          label={t('reason')}
          helper={t('reasonHelper')}
          error={problem ? t('reasonInvalid') : fieldError('reason')}
        >
          <Textarea name="reason" rows={3} maxLength={EXPENSE_REJECTION_REASON_MAX} required />
        </Field>
        <FailureMessage failure={formFailure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('cancel')}
          </Button>
          <Button type="submit" variant="danger" pending={pending}>
            {t('submit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}

/**
 * Pay a company's month (FN5, `finance.expense.reimburse`): the confirmation names the month, how
 * many claims and their total, as the preview read them; the server pays every approved claim of
 * the month not yet paid, once.
 */
export function PayMonthDialog({
  preview,
  monthName,
  returnFocusTo,
  onClose,
  onDone,
}: {
  preview: ExpenseReimbursementPreviewDto;
  monthName: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: (run: ExpenseReimbursementDto) => void;
}) {
  const t = useTranslations('finance.expenses.payDialog');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(reimburseExpenses);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    run({ entityId: preview.entityId, month: preview.month }, onDone);
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('title', { month: monthName })}</DialogTitle>
          <DialogDescription>
            {t('intro', {
              count: formatCount(preview.claimCount),
              claims: preview.claimCount,
              total: formatRupees(preview.total),
            })}
          </DialogDescription>
        </DialogHeader>
        <FailureMessage failure={failure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('cancel')}
          </Button>
          <Button type="submit" pending={pending}>
            {t('submit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}
