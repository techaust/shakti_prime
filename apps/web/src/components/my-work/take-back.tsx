'use client';

import type { LeaveRequestRowDto, RegularisationRowDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { cancelRegularisation } from '../../actions/attendance';
import { cancelLeave } from '../../actions/hr';
import { dayWithName } from '../../screens/calendar-days';
import { useAsking } from '../finance/use-asking';

// Taking back what a person asked for and nobody has answered yet. Each asks first.

/** Take back a correction of a day that still waits (`hr.regularisation.cancel`). */
export function TakeBackCorrection({ correction }: { correction: RegularisationRowDto }) {
  const t = useTranslations('myWork.attendance.corrections');
  const { ask, run, question } = useAsking(cancelRegularisation);
  const day = dayWithName(correction.onDate);
  return (
    <>
      <Button variant="secondary" size="sm" aria-label={t('takeBackLabel', { day })} onClick={ask}>
        {t('takeBack')}
      </Button>
      <Question
        {...question}
        title={t('question', { day })}
        detail={t('detail')}
        confirmLabel={t('takeBack')}
        keepLabel={t('keep')}
        onConfirm={() => {
          run({ id: correction.id }, () => t('done'));
        }}
      />
    </>
  );
}

/** Take back leave that still waits (`hr.leave.cancel`). */
export function TakeBackLeave({ request }: { request: LeaveRequestRowDto }) {
  const t = useTranslations('myWork.leave.takeBack');
  const { ask, run, question } = useAsking(cancelLeave);
  const from = dayWithName(request.fromDate);
  return (
    <>
      <Button variant="secondary" size="sm" aria-label={t('openLabel', { from })} onClick={ask}>
        {t('open')}
      </Button>
      <Question
        {...question}
        title={t('question', { type: request.leaveTypeName })}
        detail={
          request.fromDate === request.toDate
            ? t('detailDay', { from })
            : t('detail', { from, to: dayWithName(request.toDate) })
        }
        confirmLabel={t('open')}
        keepLabel={t('keep')}
        onConfirm={() => {
          run({ id: request.id }, () => t('done'));
        }}
      />
    </>
  );
}
