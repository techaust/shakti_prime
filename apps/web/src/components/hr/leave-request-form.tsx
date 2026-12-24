'use client';

import type { NamedChoiceDto } from '@shakti/contracts';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Select,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { requestLeave } from '../../actions/hr';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

type FieldError = ReturnType<typeof useFieldFailure>['fieldError'];

/**
 * Asking for leave (`hr.leave.request`) for one staff record, shared by a person's own form on
 * HR › Leave and HR's dialog on a person's page: reads the fields of `LeaveRequestFields`, asks for
 * both days and says how many working days were asked for.
 */
export function useLeaveRequest(employeeId: string, onSaved: () => void) {
  const t = useTranslations('hr.leave.form');
  const { run, pending, failure } = useCommand(requestLeave);
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'leaveTypeId',
    'fromDate',
    'toDate',
    'note',
  ]);
  const [missing, setMissing] = useState<'from' | 'to' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const fromDate = formText(data, 'fromDate');
    const toDate = formText(data, 'toDate');
    if (fromDate === '') {
      setMissing('from');
      return;
    }
    if (toDate === '') {
      setMissing('to');
      return;
    }
    setMissing(undefined);
    const note = formText(data, 'note');
    run(
      {
        employeeId,
        leaveTypeId: formText(data, 'leaveTypeId'),
        fromDate,
        toDate,
        note: note === '' ? null : note,
      },
      (asked) => {
        toast.success(t('saved', { days: asked.days }));
        onSaved();
      },
    );
  }

  return { submit, pending, missing, fieldError, formFailure };
}

/** The leave type, the first and last day and a note. */
export function LeaveRequestFields({
  types,
  missing,
  fieldError,
}: {
  types: readonly NamedChoiceDto[];
  missing: 'from' | 'to' | undefined;
  fieldError: FieldError;
}) {
  const t = useTranslations('hr.leave.form');
  return (
    <>
      <Field id="leave-type" label={t('leaveType')} error={fieldError('leaveTypeId')}>
        <Select name="leaveTypeId" defaultValue={types[0]?.id}>
          {types.map((lt) => (
            <option key={lt.id} value={lt.id}>
              {lt.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="leave-from"
          label={t('fromDate')}
          helper={t('dateHelper')}
          error={missing === 'from' ? t('dateMissing') : fieldError('fromDate')}
        >
          <DateInput name="fromDate" />
        </Field>
        <Field
          id="leave-to"
          label={t('toDate')}
          helper={t('dateHelper')}
          error={missing === 'to' ? t('dateMissing') : fieldError('toDate')}
        >
          <DateInput name="toDate" />
        </Field>
      </div>
      <Field id="leave-note" label={t('note')} helper={t('noteHelper')} error={fieldError('note')}>
        <Textarea name="note" maxLength={500} />
      </Field>
    </>
  );
}

/**
 * HR asks for leave for a person, such as one with no sign-in; their approver decides it. The
 * dialog loads whole with its form, so it opens named and with the focus in its first field.
 */
export function AskLeaveForPersonDialog({
  employeeId,
  name,
  types,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  employeeId: string;
  name: string;
  types: readonly NamedChoiceDto[];
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('hr.person');
  const form = useTranslations('hr.leave.form');
  const common = useTranslations('common');
  const { submit, pending, missing, fieldError, formFailure } = useLeaveRequest(
    employeeId,
    onSaved,
  );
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
            <DialogTitle>{t('askForm.title', { name })}</DialogTitle>
            <DialogDescription>{t('askForm.intro')}</DialogDescription>
          </DialogHeader>
          {types.length === 0 ? (
            <EmptyState message={t('balanceForm.noLeaveTypes')} />
          ) : (
            <LeaveRequestFields types={types} missing={missing} fieldError={fieldError} />
          )}
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            {types.length === 0 ? null : (
              <Button type="submit" pending={pending}>
                {form('submit')}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
