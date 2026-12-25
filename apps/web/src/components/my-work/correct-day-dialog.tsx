'use client';

import type { AttendanceDayDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { requestRegularisation } from '../../actions/attendance';
import { instantOf, istTime, typedTime } from '../../screens/attendance';
import { dayWithName } from '../../screens/calendar-days';
import { ATTENDANCE_NOTE_MAX, ATTENDANCE_NOTE_MIN } from '../../screens/contract-values';
import { useFieldFailure } from '../screens/failure';
import { FormFailure } from '../screens/form-failure';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';

export interface CorrectDayDialogProps {
  employeeId: string;
  day: AttendanceDayDto;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
}

/**
 * Asks to correct one day (`hr.regularisation.request`): the time the person came in, the time
 * they left, or both, and why. What was typed is not lost without a question.
 */
export function CorrectDayDialog({
  employeeId,
  day,
  returnFocusTo,
  onClose,
}: CorrectDayDialogProps) {
  const t = useTranslations('myWork.correct');
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(requestRegularisation);
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'checkInAt',
    'checkOutAt',
    'reason',
  ]);
  const [typed, setTyped] = useState({ checkIn: '', checkOut: '', reason: '' });
  const [tried, setTried] = useState(false);
  const guard = useLeaveGuard(Object.values(typed).some((text) => text.trim() !== ''));

  const checkInAt = typed.checkIn === '' ? null : instantOf(day.date, typed.checkIn);
  // A check-out earlier than the check-in is after midnight, on the next day.
  const cameIn = typed.checkIn === '' ? istTime(day.firstInAt) : typed.checkIn;
  const checkOutAt =
    typed.checkOut === ''
      ? null
      : instantOf(day.date, typed.checkOut, cameIn !== '' && typed.checkOut < cameIn);
  const [inAt, outAt] = [istTime(day.firstInAt), istTime(day.lastOutAt)];
  const now =
    inAt === ''
      ? outAt === ''
        ? undefined
        : t('nowOut', { time: outAt })
      : outAt === ''
        ? t('now', { time: inAt })
        : t('nowBoth', { in: inAt, out: outAt });
  const noTimes = checkInAt === null && checkOutAt === null;
  const reason = typed.reason.trim();
  const problems = {
    checkIn: checkInAt === undefined ? t('timeWrong') : noTimes ? t('timesMissing') : undefined,
    checkOut: checkOutAt === undefined ? t('timeWrong') : undefined,
    reason: reason.length < ATTENDANCE_NOTE_MIN ? t('reasonMissing') : undefined,
  };
  const shown = (name: keyof typeof problems) => (tried ? problems[name] : undefined);
  const change = (name: keyof typeof typed, text: string) => {
    setTyped((before) => ({ ...before, [name]: text }));
  };

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;
    setTried(true);
    const first = (['checkIn', 'checkOut', 'reason'] as const).find(
      (name) => problems[name] !== undefined,
    );
    if (first !== undefined || checkInAt === undefined || checkOutAt === undefined) {
      document.getElementById(`correct-${first ?? 'checkIn'}`)?.focus();
      return;
    }
    run({ employeeId, onDate: day.date, checkInAt, checkOutAt, reason }, () => {
      toast.success(t('saved'));
      onClose();
      router.refresh();
    });
  }

  const time = (name: 'checkIn' | 'checkOut') => (
    <Input
      name={name}
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      value={typed[name]}
      onChange={(event) => {
        change(name, typedTime(event.currentTarget.value));
      }}
    />
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) guard.ask(onClose);
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title', { day: dayWithName(day.date, 'long') })}</DialogTitle>
            <DialogDescription>
              {[now, t('intro')].filter((words) => words !== undefined).join(' ')}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="correct-checkIn"
              label={t('checkIn')}
              helper={t('checkInHelper')}
              error={shown('checkIn') ?? fieldError('checkInAt')}
            >
              {time('checkIn')}
            </Field>
            <Field
              id="correct-checkOut"
              label={t('checkOut')}
              helper={t('checkOutHelper')}
              error={shown('checkOut') ?? fieldError('checkOutAt')}
            >
              {time('checkOut')}
            </Field>
          </div>
          <Field
            id="correct-reason"
            label={t('reason')}
            helper={t('reasonHelper')}
            error={shown('reason') ?? fieldError('reason')}
          >
            <Textarea
              name="reason"
              rows={2}
              maxLength={ATTENDANCE_NOTE_MAX}
              value={typed.reason}
              onChange={(event) => {
                change('reason', event.currentTarget.value);
              }}
            />
          </Field>
          <FormFailure failure={formFailure} />
          <DialogFooter>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => {
                guard.ask(onClose);
              }}
            >
              {common('cancel')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
        {guard.question}
      </DialogContent>
    </Dialog>
  );
}
