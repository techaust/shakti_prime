'use client';

import type { AttendanceToDecideDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import { useState } from 'react';
import {
  approveRegularisation,
  rejectRegularisation,
  reviewCheckIns,
} from '../../actions/attendance';
import { istTime } from '../../screens/attendance';
import { dayWithName } from '../../screens/calendar-days';
import { ATTENDANCE_NOTE_MAX, ATTENDANCE_NOTE_MIN } from '../../screens/contract-values';
import type { ActionResult } from '../../actions/result';
import { useAsking } from '../finance/use-asking';

/** What a question about a check-in or a correction is about. */
type Asked = Pick<AttendanceToDecideDto, 'kind' | 'id' | 'employeeName' | 'day'>;

const accept = (row: Asked, key?: unknown): Promise<ActionResult<unknown>> =>
  row.kind === 'check_in'
    ? reviewCheckIns({ eventIds: [row.id], decision: 'accepted' }, key)
    : approveRegularisation({ id: row.id }, key);

const turnDown = (
  { row, note }: { row: Asked; note: string },
  key?: unknown,
): Promise<ActionResult<unknown>> =>
  row.kind === 'check_in'
    ? reviewCheckIns({ eventIds: [row.id], decision: 'rejected', note }, key)
    : rejectRegularisation({ id: row.id, note }, key);

/**
 * Accept a check-in (`hr.attendance.review`) or a correction (`hr.regularisation.approve`), on its
 * row or on its page. It asks first and says what it is about.
 */
export function AcceptDecision({
  row,
  question: asks,
  detail,
  to,
}: {
  row: Asked;
  /** The question and what it says, worded by the server. */
  question: string;
  detail: string;
  /** Where the page goes after; a row stays in its list. */
  to?: Route;
}) {
  const t = useTranslations('teamAttendance.accept');
  const common = useTranslations('common');
  const { ask, run, question, failure } = useAsking(accept);
  const turned = failure?.dayTimes;
  return (
    <>
      <Button
        {...(to === undefined ? { size: 'sm', variant: 'secondary' } : {})}
        aria-label={
          to === undefined
            ? t('openLabel', { day: dayWithName(row.day), person: row.employeeName })
            : undefined
        }
        onClick={ask}
      >
        {t('open')}
      </Button>
      <Question
        {...question}
        {...(turned === undefined
          ? {}
          : {
              error: t('turned', {
                in: istTime(turned.checkInAt),
                out: istTime(turned.checkOutAt),
              }),
            })}
        title={asks}
        detail={detail}
        confirmLabel={t('confirm')}
        keepLabel={common('notNow')}
        onConfirm={() => {
          run(row, () => t('done'), to);
        }}
      />
    </>
  );
}

/** Turn down a check-in or a correction, with the reason the person reads. */
export function TurnDownDecision({ row, to }: { row: Asked; to: Route }) {
  const t = useTranslations('teamAttendance.turnDown');
  const { ask, run, question } = useAsking(turnDown);
  const [tooShort, setTooShort] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setTooShort(false);
          ask();
        }}
      >
        {t('open')}
      </Button>
      <Question
        {...question}
        {...(tooShort ? { error: t('reasonMissing') } : {})}
        serious
        title={t('question', { person: row.employeeName })}
        detail={t('detail')}
        confirmLabel={t('confirm')}
        keepLabel={t('keep')}
        reason={{
          label: t('reason'),
          helper: t('reasonHelper'),
          required: true,
          maxLength: ATTENDANCE_NOTE_MAX,
          missingText: t('reasonMissing'),
        }}
        onConfirm={(note) => {
          const short = note.length < ATTENDANCE_NOTE_MIN;
          setTooShort(short);
          if (!short) run({ row, note }, () => t('done'), to);
        }}
      />
    </>
  );
}
