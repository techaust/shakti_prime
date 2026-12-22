'use client';

import type {
  AttendanceDayMark,
  AttendanceDayStatus,
  RegularisationState,
} from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import {
  DAY_STATUS_TONE,
  hoursAndMinutes,
  istTime,
  REGULARISATION_STATE_TONE,
} from '../../screens/attendance';

// HR2: the words My attendance and Team attendance share for a day and a request.

/** A day's status as a badge. */
export function DayStatus({ status }: { status: AttendanceDayStatus }) {
  const t = useTranslations('hr.attendance.status');
  return <StatusBadge tone={DAY_STATUS_TONE[status]}>{t(status)}</StatusBadge>;
}

/** A request's state as a badge. */
export function RegularisationState({ state }: { state: RegularisationState }) {
  const t = useTranslations('hr.attendance.requestState');
  return <StatusBadge tone={REGULARISATION_STATE_TONE[state]}>{t(state)}</StatusBadge>;
}

/** The marks beside a day, in words, joined. */
export function useMarksText(): (marks: readonly AttendanceDayMark[]) => string {
  const t = useTranslations('hr.attendance.marks');
  const hr = useTranslations('hr');
  return (marks) => marks.map((m) => t(m)).join(hr('listSeparator'));
}

/** Minutes worked as hours and minutes; empty when unknown. */
export function useWorkedText(): (minutes: number | null) => string {
  const t = useTranslations('hr.attendance');
  return (minutes) => (minutes === null ? '' : t('worked', hoursAndMinutes(minutes)));
}

/** A time of day in India, or nothing. */
export function timeText(value: string | null): string {
  return value === null ? '' : istTime(value);
}
