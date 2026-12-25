'use client';

import type { EmployeeSheetDto, LeaveBalanceDto } from '@shakti/contracts';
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
import { useEffect, useState, type SyntheticEvent } from 'react';
import { adjustLeave, getEmployee } from '../../actions/hr';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';

export interface ChangeLeaveDialogProps {
  employeeId: string;
  name: string;
  /** What the person has left of each kind; read when it opens where the page does not hold it. */
  balances?: readonly LeaveBalanceDto[] | undefined;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}

const DAYS = /^-?\d{1,3}(\.[05])?$/;

/**
 * HR gives days of a kind of leave, or corrects what is left either way, with a reason
 * (`hr.leave.adjust`).
 */
export function ChangeLeaveDialog({
  employeeId,
  name,
  balances: given,
  returnFocusTo,
  onClose,
  onSaved,
}: ChangeLeaveDialogProps) {
  const t = useTranslations('hr.person.balanceForm');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(adjustLeave);
  const { fieldError, formFailure } = useFieldFailure(failure, ['days', 'reason', 'leaveTypeId']);
  const [problem, setProblem] = useState<'days' | 'reason' | undefined>();
  const [read, setRead] = useState<readonly LeaveBalanceDto[]>();
  const { load, failure: unread } = useQuery<EmployeeSheetDto>();
  const balances = given ?? read;
  const known = given !== undefined;
  useEffect(() => {
    if (known) return;
    load(
      () => getEmployee({ id: employeeId }),
      (sheet) => {
        setRead(sheet.balances);
      },
    );
  }, [known, employeeId, load]);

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
      document.getElementById('balance-days')?.focus();
      return;
    }
    if (reason.length === 0) {
      setProblem('reason');
      document.getElementById('balance-reason')?.focus();
      return;
    }
    setProblem(undefined);
    run({ employeeId, leaveTypeId: formText(data, 'leaveTypeId'), kind, days, reason }, () => {
      toast.success(t('saved'));
      onSaved();
    });
  }

  const fields = balances !== undefined && balances.length > 0;
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title', { name })}</DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          {balances === undefined ? (
            unread === undefined ? (
              <p role="status">{t('loading')}</p>
            ) : (
              <FailureMessage failure={unread} />
            )
          ) : balances.length === 0 ? (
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
            {fields ? (
              <Button type="submit" pending={pending}>
                {t('submit')}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
