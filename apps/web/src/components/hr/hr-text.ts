'use client';

import type { LeaveRequestDto, LeaveRequestState } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { LEAVE_REQUEST_STATES } from '../../screens/contract-values';
import { formatDate } from '../../screens/format';

/** A company a setting or a person belongs to, or the whole group (`id` null). */
export interface CompanyOption {
  id: number | null;
  name: string;
}

/** The badge tone of each state of a leave request. */
export const LEAVE_STATE_TONE: Readonly<Record<LeaveRequestState, StatusTone>> = {
  requested: 'warning',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
};

/** A leave request's state in words. */
export function useLeaveStateText(): (state: string) => string {
  const t = useTranslations('hr.leaveState');
  return (state) =>
    (LEAVE_REQUEST_STATES as readonly string[]).includes(state)
      ? t(state as LeaveRequestState)
      : state;
}

/**
 * How a leave request stands, in words: one never approved was "Taken back", approved leave that
 * HR ended whole is "Cancelled". Both are stored as `cancelled`.
 */
export function useLeaveRequestStateText(): (
  request: Pick<LeaveRequestDto, 'state' | 'withdrawnAt'>,
) => string {
  const t = useTranslations('hr.leaveState');
  const stateText = useLeaveStateText();
  return ({ state, withdrawnAt }) =>
    state === 'cancelled' && withdrawnAt !== null ? t('withdrawn') : stateText(state);
}

/**
 * The note shown with a leave, on the person's own list and on their page alike: why HR cancelled
 * days of it, and to when it was; else what the approver said, else what was asked.
 */
export function useLeaveNote(): (
  request: Pick<
    LeaveRequestDto,
    'state' | 'approvedToDate' | 'withdrawReason' | 'decisionNote' | 'note'
  >,
) => string {
  const t = useTranslations('hr');
  return (r) =>
    r.state === 'approved' && r.approvedToDate !== null
      ? t('cutShort', { date: formatDate(r.approvedToDate), reason: r.withdrawReason ?? '' })
      : (r.withdrawReason ?? r.decisionNote ?? r.note ?? '');
}

type WeekdayCode = '1' | '2' | '3' | '4' | '5' | '6' | '7';

/** A day of the week (ISO 1 to 7) in words. */
export function useDayName(): (day: number) => string {
  const t = useTranslations('hr');
  return (day) => t(`weekday.${String(day) as WeekdayCode}`);
}

/** A shift's days off in words, joined; "None" when it has none. */
export function useWeekdayText(): (days: readonly number[]) => string {
  const t = useTranslations('hr');
  const dayName = useDayName();
  return (days) =>
    days.length === 0 ? t('noDaysOff') : days.map(dayName).join(t('listSeparator'));
}

/** A company's name by id; the whole group for null. */
export function companyName(companies: readonly CompanyOption[], id: number | null): string {
  return companies.find((c) => c.id === id)?.name ?? '';
}
