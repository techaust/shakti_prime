'use client';

import { REINSTATE_REASON_MAX } from '../../screens/contract-values';
import { DateInput, toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { reinstateEmployee } from '../../actions/hr';
import { formatDate } from '../../screens/format';
import { useAct } from './use-act';

/**
 * Puts a person back on the staff list (`hr.employee.reinstate`), after a slip or when they come
 * back: from which day and why, what goes on, what does not come back by itself, and that their
 * sign-in is an Executive's to open. Drawn for one opening.
 */
export function ReinstateQuestion({
  employeeId,
  name,
  leftOn,
  leaveNotBack = [],
  returnFocusTo,
  onClose,
  onDone,
}: {
  employeeId: string;
  name: string;
  /** Their last day; left out where the screen has not read it. */
  leftOn?: string | null;
  /** The leave cancelled when they left, which stays cancelled. */
  leaveNotBack?: readonly { from: string; to: string }[];
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('leaving.reinstate');
  const common = useTranslations('leaving');
  const { run, pending, refusal } = useAct(reinstateEmployee);
  const [backFrom, setBackFrom] = useState<string>();
  return (
    <Question
      open
      onOpenChange={onClose}
      title={t('title', { name })}
      detail={
        <>
          <span className="block">{t('sameRecord')}</span>
          <span className="mt-2 block">{t('daysBetween')}</span>
          {leaveNotBack.length === 0 ? null : (
            <span className="mt-2 block">
              {t('leaveNotBack', {
                days: new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(
                  leaveNotBack.map(({ from, to }) =>
                    from === to
                      ? formatDate(from)
                      : t('leaveSpan', { from: formatDate(from), to: formatDate(to) }),
                  ),
                ),
              })}
            </span>
          )}
          <span className="mt-2 block">{t('signIn')}</span>
        </>
      }
      confirmLabel={t('submit')}
      keepLabel={common('cancel')}
      pending={pending}
      error={refusal}
      field={{
        label: t('backFrom'),
        helper:
          leftOn == null ? t('dateHelper') : t('dateHelperAfter', { date: formatDate(leftOn) }),
        control: (
          <DateInput
            onValueChange={(iso) => {
              setBackFrom(iso);
            }}
          />
        ),
        problem: backFrom === undefined ? t('backFromMissing') : undefined,
      }}
      reason={{
        label: t('reason'),
        helper: t('reasonHelper'),
        required: true,
        maxLength: REINSTATE_REASON_MAX,
        missingText: t('reasonMissing'),
      }}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
      onConfirm={(reason) => {
        run({ id: employeeId, backFrom, reason }, () => {
          toast.success(t('done', { name }));
          onDone();
        });
      }}
    />
  );
}
