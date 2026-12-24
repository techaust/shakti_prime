'use client';

import type { LeaveRequestRowDto, LeaveWithdrawalDto } from '@shakti/contracts';
import { useFormatter, useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { isoDayBefore } from './iso-day';

/** All of the leave, or the days after the last one kept (undefined while none is typed). */
export type CancelChoice = { part: 'all' } | { part: 'after'; day: string | undefined };

/**
 * What the question opens on. For leave under way, the days still to come: today stays leave,
 * since a day cancelled with no check-in counts as Absent, or, on its last day, today alone is
 * cancelled. For any other leave, all of it.
 */
export function openingChoice(
  leave: Pick<LeaveRequestRowDto, 'fromDate' | 'toDate'>,
  today: string,
): CancelChoice {
  const { fromDate, toDate } = leave;
  if (fromDate === toDate || today < fromDate || today > toDate) return { part: 'all' };
  return { part: 'after', day: today < toDate ? today : isoDayBefore(today) };
}

/** Whether the figures were worked out on the leave the person has on the screen. */
export const isSameLeave = (
  request: Pick<LeaveRequestRowDto, 'toDate'>,
  effect: Pick<LeaveWithdrawalDto, 'leaveToDate'>,
): boolean => effect.leaveToDate === request.toDate;

/**
 * What cancelling the part chosen does, one line for each thing it changes or leaves; when the
 * leave has changed since the page was read, that alone.
 */
export function CancelLeaveEffect({
  request,
  whole,
  effect,
}: {
  request: Pick<LeaveRequestRowDto, 'leaveTypeName' | 'toDate'>;
  whole: boolean;
  effect: LeaveWithdrawalDto;
}) {
  const t = useTranslations('hr.person.cancelForm');
  const hr = useTranslations('hr');
  const monthName = useMonthName();
  if (!isSameLeave(request, effect)) {
    return <FailureMessage failure={{ error: 'leave_changed', attempt: 1 }} />;
  }
  const type = request.leaveTypeName;
  const balance = hr('days', { count: effect.balanceAfter });
  const [from, to] = [formatDate(effect.cancelledFrom), formatDate(effect.cancelledTo)];
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5">
      <li>{from === to ? t('cancelledDay', { day: from }) : t('cancelledDays', { from, to })}</li>
      <li>
        {effect.daysReturned === 0
          ? t('noneReturned', { type, balance })
          : t('returned', { days: hr('days', { count: effect.daysReturned }), type, balance })}
      </li>
      {whole ? null : <li>{t('kept', { days: hr('days', { count: effect.daysKept }) })}</li>}
      <li>{t('attendance')}</li>
      {effect.daysAbsent === 'none' ? null : <li>{t(`absent.${effect.daysAbsent}`)}</li>}
      {effect.sheetMonths === null ? (
        <li>{t('sheetsUnknown')}</li>
      ) : effect.sheetMonths.length === 0 ? null : (
        <li>
          {t('sheets', { months: effect.sheetMonths.map(monthName).join(hr('listSeparator')) })}
        </li>
      )}
      {effect.onSchedule ? <li>{t('visits')}</li> : null}
    </ul>
  );
}

/** A month by a day of it, as the salary sheets' pages name it: "October 2026". */
export function useMonthName(): (day: string) => string {
  const format = useFormatter();
  return (day) =>
    format.dateTime(new Date(`${day}T00:00:00Z`), {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
}
