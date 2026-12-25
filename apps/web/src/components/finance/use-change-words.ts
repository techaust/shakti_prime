'use client';

import type { MoneyChangeDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatCount, formatRupees } from '../../screens/format';

/** The refusals of an act whose sums, record or step are no longer those the person was shown. */
const CHANGED = [
  'expense_month_changed',
  'expense_month_reimbursed',
  'expense_claim_moved',
  'reconciliation_record_changed',
  'reconciliation_order_changed',
  'reconciliation_record_matched',
  'reconciliation_record_gone',
  'reconciliation_link_changed',
  'tally_snapshot_changed',
  'tally_snapshot_not_held',
] as const;

/** Whether an act was refused because what its page showed has changed since. */
export const isChanged = (error: string | undefined): boolean =>
  CHANGED.some((reason) => reason === error);

/**
 * What changed while a question stood open, with the count, the sum and the name the server gave,
 * and that nothing was done. The refusal's own sentence stands in for one that says no more.
 */
export function useChangeWords(): (change: MoneyChangeDto) => string {
  const t = useTranslations('moneyChanged');
  return (change) => {
    const by = (name: string | null) => name ?? t('someone');
    const match = (made: { order: string | null; by: string | null; automatic: boolean }) => ({
      number: made.order ?? t('anOrder'),
      how: made.automatic ? 'automatic' : 'person',
      by: by(made.by),
    });
    switch (change.what) {
      case 'claims_paid':
        return t('claimsPaid', {
          count: change.claims,
          shown: formatCount(change.claims),
          total: formatRupees(change.total),
          by: by(change.by),
        });
      case 'record':
        return t('recordNow', {
          same: change.sameSum ? 'yes' : 'no',
          amount: formatRupees(change.amount),
        });
      case 'record_matched':
        return t('recordMatched', match(change));
      case 'record_gone':
        return t('recordGone');
      case 'match_moved':
        return t('matchMoved', match(change));
      case 'match_undone':
        return t('matchUndone', {
          how: change.automatic ? 'automatic' : 'person',
          by: by(change.by),
        });
      case 'month_stock':
        return t(change.version === 1 ? 'monthRecorded' : 'monthCorrected', {
          by: by(change.by),
          amount: formatRupees(change.tallyValue),
        });
      case 'check_confirmed':
        return t('checkConfirmed', { by: by(change.by) });
      case 'order':
        return t('order', {
          any: Number(change.owed) === 0 ? 'no' : 'yes',
          owed: formatRupees(change.owed),
        });
      case 'claim':
        return t('claim', { state: change.state, by: by(change.by) });
      case 'check':
        if (change.sameCounts) return t('otherOrders');
        return `${t('records', { count: change.records })} ${t('payments', { count: change.payments })}`;
    }
  };
}
