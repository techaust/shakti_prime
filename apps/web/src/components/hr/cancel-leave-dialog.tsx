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
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { getLeaveWithdrawal, withdrawLeave } from '../../actions/hr';
import { formatDate } from '../../screens/format';
import { istToday } from '../../screens/ist';
import { salarySheetMonthHref } from '../../screens/salary-sheets';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { FormFailure } from '../screens/form-failure';
import { useCommand, useQuery } from '../screens/use-command';
import { CancelLeaveEffect, isSameLeave, openingChoice, useMonthName } from './cancel-leave-effect';
import { isoDayBefore } from './iso-day';

/**
 * HR cancels approved leave (`hr.leave.withdraw`, docs/03-roadmap-appendix/phase5.md §6.4), whole
 * or its days after a last day kept, with a reason; for leave under way it opens on the days still
 * to come. What it does is worked out by the command's own function and shown first; nothing can be
 * sent before that is on the screen, for the part chosen and for the leave the page shows. Where a salary sheet is already made for a cancelled day, the answer stays open with a
 * link to each such month.
 */
export function CancelLeaveDialog({
  request,
  readers,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  request: LeaveRequestRowDto;
  /** Who reads the reason besides the General Manager, HR and the Executive. */
  readers: { person: boolean; manager: boolean };
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  /** The leave has changed, whole or in part: the page behind reads itself again. */
  onSaved: (whole: boolean) => void;
}) {
  const t = useTranslations('hr.person.cancelForm');
  const hr = useTranslations('hr');
  const common = useTranslations('common');
  const monthName = useMonthName();
  const { run, pending, failure } = useCommand(withdrawLeave);
  const { fieldError, formFailure } = useFieldFailure(failure, ['lastDayKept', 'reason']);
  const [opening] = useState(() => openingChoice(request, istToday(new Date())));
  const [part, setPart] = useState(opening.part);
  const [day, setDay] = useState(opening.part === 'after' ? opening.day : undefined);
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

  const work = useCallback(() => {
    if (chosen === undefined) return;
    load(
      () => getLeaveWithdrawal({ id, lastDayKept: chosen }),
      (answer) => {
        setWorked((before) => ({ ...before, [chosen ?? 'all']: answer }));
      },
    );
  }, [id, chosen, load]);
  useEffect(work, [work]);
  const saved = () => {
    onSaved(chosen === null);
  };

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
    if (effect === undefined || !isSameLeave(request, effect)) return;
    const seen = { seenToDate: request.toDate, seenDaysKept: effect.daysKept };
    run({ id: request.id, lastDayKept: chosen, ...seen, reason }, (answer) => {
      if (answer.sheetMonths !== null && answer.sheetMonths.length > 0) {
        setDone(answer);
        return;
      }
      toast.success(
        answer.daysReturned === 0
          ? t('savedNone')
          : t('saved', { days: days(answer.daysReturned) }),
      );
      saved();
    });
  }

  if (done !== undefined) {
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) saved();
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
            <Button onClick={saved}>{common('close')}</Button>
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
            helper={t('reasonHelper', {
              readers: readers.person
                ? readers.manager
                  ? 'both'
                  : 'person'
                : readers.manager
                  ? 'manager'
                  : 'none',
            })}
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
              <CancelLeaveEffect request={request} whole={chosen === null} effect={effect} />
            ) : unread !== undefined && !working ? (
              <div className="flex flex-col items-start gap-2">
                <FailureMessage failure={unread} />
                {unread.error.startsWith('leave_') ? null : (
                  <Button variant="secondary" size="sm" onClick={work}>
                    {t('tryAgain')}
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-text-muted">{t('working')}</p>
            )}
          </section>
          <FormFailure failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" disabled={pending} onClick={onClose}>
              {t('keep')}
            </Button>
            <Button
              type="submit"
              variant="danger"
              pending={pending}
              disabled={
                chosen !== undefined && (effect === undefined || !isSameLeave(request, effect))
              }
            >
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
