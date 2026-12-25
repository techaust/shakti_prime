'use client';

import { Button } from '@shakti/ui';
import { MoreMenu } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { cancelIncentive, confirmIncentiveMonth } from '../../actions/incentives';
import { monthName } from '../../screens/calendar-days';
import { INCENTIVE_REASON_MAX } from '../../screens/contract-values';
import { formatCount, formatRupees } from '../../screens/format';
import { useAsking } from '../finance/use-asking';
import { useAsRead } from '../screens/use-as-read';

/**
 * Confirm the month (`hr.incentive.confirm_month`): it asks first, saying to how many people it
 * pays out how much. Where that changed meanwhile it says so, and the next press agrees to that.
 */
export function ConfirmMonth({
  entityId,
  month,
  people,
  amount,
}: {
  entityId: number;
  month: string;
  people: number;
  amount: string;
}) {
  const t = useTranslations('incentives.confirm');
  const common = useTranslations('common');
  const { ask, run, question, failure } = useAsking(confirmIncentiveMonth);
  const { seen, changed } = useAsRead({ people, amount }, failure, {
    people: { label: t('people'), show: formatCount },
    amount: { label: t('amount'), show: formatRupees },
  });
  const name = monthName(month);
  return (
    <>
      <Button onClick={ask}>{t('open')}</Button>
      <Question
        {...question}
        title={t('question', { month: name })}
        detail={t('detail', { people: seen.people, amount: formatRupees(seen.amount) })}
        confirmLabel={t('confirm')}
        keepLabel={common('notNow')}
        error={changed === undefined ? question.error : undefined}
        changed={changed}
        onConfirm={() => {
          run({ entityId, month, seen }, ({ released }) =>
            t('done', { month: name, count: released }),
          );
        }}
      />
    </>
  );
}

/** A commission whose order a credit note settled. */
export interface StuckCommission {
  accrualId: string;
  orderNo: string;
  amount: string;
}

/**
 * Cancel a commission no payment will ever pay out (`hr.incentive.cancel`), under the header's
 * More, with the reason that is kept with it.
 */
export function CancelCommissions({
  entityId,
  name,
  stuck,
}: {
  entityId: number;
  name: string;
  stuck: readonly StuckCommission[];
}) {
  const t = useTranslations('incentives.cancel');
  const shell = useTranslations('shell');
  const button = useRef<HTMLButtonElement>(null);
  const [chosen, setChosen] = useState<StuckCommission>();
  const { ask, run, question } = useAsking(cancelIncentive);
  return (
    <>
      <MoreMenu
        label={t('more', { name })}
        failed={shell('moreFailed')}
        buttonRef={button}
        items={stuck.map((commission) => ({
          id: commission.accrualId,
          label: stuck.length === 1 ? t('open') : t('openOrder', { order: commission.orderNo }),
          serious: true,
          onSelect: () => {
            setChosen(commission);
            ask();
          },
        }))}
      />
      <Question
        {...question}
        serious
        title={t('question', { amount: formatRupees(chosen?.amount ?? '0') })}
        detail={t('detail', { order: chosen?.orderNo ?? '', name })}
        confirmLabel={t('confirm')}
        keepLabel={t('keep')}
        returnFocusTo={() => [button.current, document.getElementById('main-content')]}
        reason={{
          label: t('reason'),
          helper: t('reasonHelper'),
          required: true,
          maxLength: INCENTIVE_REASON_MAX,
          missingText: t('reasonMissing'),
        }}
        onConfirm={(reason) => {
          if (chosen === undefined) return;
          run({ entityId, accrualId: chosen.accrualId, reason }, () => t('done'));
        }}
      />
    </>
  );
}
