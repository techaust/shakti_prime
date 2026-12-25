'use client';

import type { LeaveBalanceDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type ComponentProps, type SyntheticEvent } from 'react';
import { adjustLeave } from '../../actions/hr';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/** The question that changes a leave balance; a person's page fetches it when it is asked for. */
export function BalanceDialog({
  returnFocusTo,
  ...form
}: ComponentProps<typeof BalanceForm> & { returnFocusTo: ReturnFocusTo }) {
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) form.onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <BalanceForm {...form} />
      </DialogContent>
    </Dialog>
  );
}

const DAYS = /^-?\d{1,3}(\.[05])?$/;

/** HR grants days of a leave type, or corrects a balance either way, with a reason. */
function BalanceForm({
  employeeId,
  name,
  balances,
  onClose,
  onSaved,
}: {
  employeeId: string;
  name: string;
  balances: readonly LeaveBalanceDto[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('hr.person.balanceForm');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(adjustLeave);
  const { fieldError, formFailure } = useFieldFailure(failure, ['days', 'reason', 'leaveTypeId']);
  const [problem, setProblem] = useState<'days' | 'reason' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const kind = formText(data, 'kind');
    const daysText = formText(data, 'days');
    const reason = formText(data, 'reason');
    const days = Number(daysText);
    if (!DAYS.test(daysText) || days === 0 || (kind === 'grant' && days < 0)) {
      setProblem('days');
      return;
    }
    if (reason.length === 0) {
      setProblem('reason');
      return;
    }
    setProblem(undefined);
    run({ employeeId, leaveTypeId: formText(data, 'leaveTypeId'), kind, days, reason }, () => {
      toast.success(t('saved'));
      onSaved();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('title', { name })}</DialogTitle>
        <DialogDescription>{t('intro')}</DialogDescription>
      </DialogHeader>
      {balances.length === 0 ? (
        <EmptyState message={t('noLeaveTypes')} />
      ) : (
        <>
          <Field id="balance-type" label={t('leaveType')} error={fieldError('leaveTypeId')}>
            <Select name="leaveTypeId" defaultValue={balances[0]?.leaveTypeId}>
              {balances.map((b) => (
                <option key={b.leaveTypeId} value={b.leaveTypeId}>
                  {b.leaveTypeName}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="balance-kind" label={t('kind')}>
            <Select name="kind" defaultValue="grant">
              <option value="grant">{t('grant')}</option>
              <option value="adjust">{t('adjust')}</option>
            </Select>
          </Field>
          <Field
            id="balance-days"
            label={t('days')}
            helper={t('daysHelper')}
            error={problem === 'days' ? t('daysInvalid') : fieldError('days')}
          >
            <Input name="days" inputMode="decimal" autoComplete="off" maxLength={6} />
          </Field>
          <Field
            id="balance-reason"
            label={t('reason')}
            error={problem === 'reason' ? t('reasonMissing') : fieldError('reason')}
          >
            <Textarea name="reason" maxLength={300} />
          </Field>
        </>
      )}
      <FailureMessage failure={formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {common('cancel')}
        </Button>
        {balances.length === 0 ? null : (
          <Button type="submit" pending={pending}>
            {t('submit')}
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}
