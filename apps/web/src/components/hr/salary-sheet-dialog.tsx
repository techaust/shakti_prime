'use client';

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
import { useState, type SyntheticEvent } from 'react';
import { issueSalarySheet, type SalarySheetMadeDto } from '../../actions/salary-sheets';
import { SALARY_SHEET_REASON_MAX, SALARY_SHEET_REASON_MIN } from '../../screens/contract-values';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/**
 * Make a month's sheet for the CA (HR4, `hr.salary_sheet.issue`): the confirmation says the sheet
 * takes the month's figures as they stand and is never changed; a version after the first asks
 * why it replaces the one before, which the CA reads on the sheet. `seenVersion` is the version
 * the page showed, so a version someone made meanwhile refuses this one.
 */
export function MakeSheetDialog({
  entityId,
  month,
  monthLabel,
  seenVersion,
  returnFocusTo,
  onClose,
  onDone,
}: {
  entityId: number;
  month: string;
  monthLabel: string;
  seenVersion: number;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: (made: SalarySheetMadeDto) => void;
}) {
  const t = useTranslations('hr.salarySheets.makeDialog');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(issueSalarySheet);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);
  const [problem, setProblem] = useState(false);
  const version = seenVersion + 1;
  const later = seenVersion > 0;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const reason = later ? formText(new FormData(e.currentTarget), 'reason').trim() : undefined;
    if (
      reason !== undefined &&
      (reason.length < SALARY_SHEET_REASON_MIN || reason.length > SALARY_SHEET_REASON_MAX)
    ) {
      setProblem(true);
      return;
    }
    setProblem(false);
    run({ entityId, month, seenVersion, ...(reason === undefined ? {} : { reason }) }, onDone);
  }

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
            <DialogTitle>
              {later
                ? t('titleVersion', { version, month: monthLabel })
                : t('title', { month: monthLabel })}
            </DialogTitle>
            <DialogDescription>
              {later ? t('introVersion', { version, previous: seenVersion }) : t('intro')}
            </DialogDescription>
          </DialogHeader>
          {later ? (
            <Field
              id="salary-sheet-reason"
              label={t('reason')}
              helper={t('reasonHelper')}
              error={problem ? t('reasonInvalid') : fieldError('reason')}
            >
              <Textarea name="reason" rows={3} maxLength={SALARY_SHEET_REASON_MAX} required />
            </Field>
          ) : null}
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
