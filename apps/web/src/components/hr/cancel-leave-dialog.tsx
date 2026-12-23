'use client';

import type { LeaveRequestRowDto, LeaveWithdrawalDto } from '@shakti/contracts';
import {
  Button,
  DateInput,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useFormatter, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState, type SyntheticEvent } from 'react';
import { getLeaveWithdrawal, withdrawLeave } from '../../actions/hr';
import { formatDate } from '../../screens/format';
import { salarySheetMonthHref } from '../../screens/salary-sheets';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';
import { isoDayBefore } from './iso-day';

type Part = 'all' | 'after';

/**
 * HR cancels approved leave (`hr.leave.withdraw`, docs/03-roadmap-appendix/phase5.md §6.4), whole
 * or its days after a last day kept, with a reason. What it does is worked out by the command's
 * own function and shown first; nothing can be sent before that is on the screen, for the part
 * chosen. Where a salary sheet is already made for a cancelled day, the answer stays open with a
 * link to each such month.
 */
export function CancelLeaveDialog({
  request,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  request: LeaveRequestRowDto;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  /** The leave has changed: the page behind reads itself again. */
  onSaved: () => void;
}) {
  const t = useTranslations('hr.person.cancelForm');
  const hr = useTranslations('hr');
  const common = useTranslations('common');
  const monthName = useMonthName();
  const { run, pending, failure } = useCommand(withdrawLeave);
  const { fieldError, formFailure } = useFieldFailure(failure, ['lastDayKept', 'reason']);
  const [part, setPart] = useState<Part>('all');
  const [day, setDay] = useState<string | undefined>();
  const [problem, setProblem] = useState<'day' | 'reason' | undefined>();
  const { load, pending: working, failure: unread } = useQuery<LeaveWithdrawalDto>();
  /** What cancelling each part chosen so far comes to, so a late answer is never another part's. */
  const [worked, setWorked] = useState<Readonly<Record<string, LeaveWithdrawalDto>>>({});
  const [done, setDone] = useState<LeaveWithdrawalDto | undefined>();
  const type = request.leaveTypeName;
  const days = (count: number) => hr('days', { count });
  /** The part chosen: its last day kept, null for all of it, undefined while no day is typed. */
  const chosen = part === 'all' ? null : day;
  const effect = chosen === undefined ? undefined : worked[chosen ?? 'all'];
  const { id } = request;

  useEffect(() => {
    if (chosen === undefined) return;
    load(
      () => getLeaveWithdrawal({ id, lastDayKept: chosen }),
      (answer) => {
        setWorked((before) => ({ ...before, [chosen ?? 'all']: answer }));
      },
    );
  }, [id, chosen, load]);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    if (chosen === undefined) {
      setProblem('day');
      return;
    }
    const reason = formText(new FormData(e.currentTarget), 'reason');
    if (reason === '') {
      setProblem('reason');
      return;
    }
    setProblem(undefined);
    if (effect === undefined) return;
    run({ id: request.id, lastDayKept: chosen, seenToDate: request.toDate, reason }, (answer) => {
      if (answer.sheetMonths !== null && answer.sheetMonths.length > 0) {
        setDone(answer);
        return;
      }
      toast.success(
        answer.daysReturned === 0
          ? t('savedNone')
          : t('saved', { days: days(answer.daysReturned) }),
      );
      onSaved();
    });
  }

  if (done !== undefined) {
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) onSaved();
        }}
      >
        <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
          <DialogHeader>
            <DialogTitle>{t('doneTitle')}</DialogTitle>
            <DialogDescription>
              {t('doneIntro', {
                days: days(done.daysReturned),
                type,
                balance: days(done.balanceAfter),
              })}
            </DialogDescription>
          </DialogHeader>
          <p>{t('doneSheets')}</p>
          <ul className="flex flex-col gap-2">
            {(done.sheetMonths ?? []).map((monthEnd) => (
              <li key={monthEnd}>
                <Link
                  href={salarySheetMonthHref(request.entityId, monthEnd.slice(0, 7), {
                    check: true,
                  })}
                  className="text-accent-text hover:underline"
                >
                  {monthName(monthEnd)}
                </Link>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button onClick={onSaved}>{common('close')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title', { name: request.employeeName })}</DialogTitle>
            <DialogDescription>
              {t('intro', {
                type,
                span: hr('span', {
                  from: formatDate(request.fromDate),
                  to: formatDate(request.toDate),
                }),
                days: days(request.days),
              })}
            </DialogDescription>
          </DialogHeader>
          {request.fromDate === request.toDate ? null : (
            <RadioField
              legend={t('part')}
              name="part"
              value={part}
              onValueChange={(next) => {
                setPart(next);
                setProblem(undefined);
              }}
              options={[
                { value: 'all', label: t('all') },
                { value: 'after', label: t('after') },
              ]}
            />
          )}
          {part === 'after' ? (
            <Field
              id="cancel-leave-day"
              label={t('lastDayKept')}
              helper={t('lastDayKeptHelper', {
                from: formatDate(request.fromDate),
                to: formatDate(isoDayBefore(request.toDate)),
              })}
              error={problem === 'day' ? t('lastDayMissing') : fieldError('lastDayKept')}
            >
              <DateInput
                name="lastDayKept"
                defaultValue={day ?? ''}
                onValueChange={(iso) => {
                  setDay(iso);
                  setProblem(undefined);
                }}
              />
            </Field>
          ) : null}
          <Field
            id="cancel-leave-reason"
            label={t('reason')}
            helper={t('reasonHelper')}
            error={problem === 'reason' ? t('reasonMissing') : fieldError('reason')}
          >
            <Textarea name="reason" maxLength={300} />
          </Field>
          <section
            aria-labelledby="cancel-leave-effect"
            aria-live="polite"
            className="border-border flex flex-col gap-1 border-t pt-3"
          >
            <h3 id="cancel-leave-effect" className="font-medium">
              {t('effect')}
            </h3>
            {chosen === undefined ? (
              <p className="text-text-muted">{t('chooseDay')}</p>
            ) : effect !== undefined ? (
              <Effect type={type} whole={chosen === null} effect={effect} />
            ) : unread !== undefined && !working ? (
              <FailureMessage failure={unread} />
            ) : (
              <p className="text-text-muted">{t('working')}</p>
            )}
          </section>
          <FailureMessage failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" disabled={pending} onClick={onClose}>
              {t('keep')}
            </Button>
            <Button
              type="submit"
              variant="danger"
              pending={pending}
              disabled={chosen !== undefined && effect === undefined}
            >
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** What cancelling the part chosen does, one line for each thing it changes or leaves. */
function Effect({
  type,
  whole,
  effect,
}: {
  type: string;
  whole: boolean;
  effect: LeaveWithdrawalDto;
}) {
  const t = useTranslations('hr.person.cancelForm');
  const hr = useTranslations('hr');
  const monthName = useMonthName();
  const balance = hr('days', { count: effect.balanceAfter });
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5">
      <li>
        {effect.daysReturned === 0
          ? t('noneReturned', { type, balance })
          : t('returned', { days: hr('days', { count: effect.daysReturned }), type, balance })}
      </li>
      {whole ? null : <li>{t('kept', { days: hr('days', { count: effect.daysKept }) })}</li>}
      <li>{t('attendance')}</li>
      {effect.sheetMonths === null ? (
        <li>{t('sheetsUnknown')}</li>
      ) : effect.sheetMonths.length === 0 ? null : (
        <li>
          {t('sheets', { months: effect.sheetMonths.map(monthName).join(hr('listSeparator')) })}
        </li>
      )}
      <li>{t('visits')}</li>
    </ul>
  );
}

/** A month by a day of it, as the salary sheets' pages name it: "October 2026". */
function useMonthName(): (day: string) => string {
  const format = useFormatter();
  return (day) =>
    format.dateTime(new Date(`${day}T00:00:00Z`), {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
}
