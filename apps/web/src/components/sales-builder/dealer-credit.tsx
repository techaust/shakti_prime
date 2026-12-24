'use client';

import type { DealerOrderCreditDto } from '@shakti/contracts';
import type { CardField } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import { formatRupees } from '../../screens/format';

/**
 * How an order stands against its dealer's credit before it is confirmed, every figure worked out by
 * the server with the total (`creditStanding()`): what they owe, what they would owe with this order,
 * the limit, and what is left of it or over it.
 */
export function DealerCredit({ credit }: { credit: DealerOrderCreditDto }) {
  const t = useTranslations('salesBuilder.credit');
  const amount = (id: string, value: string): CardField => ({
    id,
    label: t(id as 'owes'),
    value: formatRupees(value),
    numeric: true,
  });
  return (
    <Facts
      items={[
        amount('owes', credit.owes),
        amount('withOrder', credit.owesWithOrder),
        credit.limit === null
          ? { id: 'limit', label: t('limit'), value: t('noLimit') }
          : amount('limit', credit.limit),
        ...(credit.left === null ? [] : [amount('left', credit.left)]),
        ...(credit.over === null
          ? []
          : [
              {
                id: 'over',
                label: t('over'),
                value: <span className="text-danger">{formatRupees(credit.over)}</span>,
                numeric: true,
              },
            ]),
        ...(credit.creditDays === null
          ? []
          : [{ id: 'days', label: t('days'), value: credit.creditDays, numeric: true }]),
      ]}
    />
  );
}

/**
 * Said before the order is made: that it will be held, why, and who lets it go. It stops nothing,
 * since the hold is the rule and not a refusal.
 */
export function WillBeHeld({ credit }: { credit: DealerOrderCreditDto | null }) {
  const t = useTranslations('salesBuilder.held');
  if (credit?.hold == null) return null;
  return (
    <WaitBand
      tone="others"
      title={t('title')}
      detail={
        credit.hold === 'credit_limit_exceeded'
          ? t('overLimit', { over: formatRupees(credit.over ?? '0.00') })
          : credit.hold === 'credit_limit_missing'
            ? t('noLimit')
            : t('overdue', {
                invoice: credit.oldestInvoiceNo ?? t('anInvoice'),
                days: credit.oldestInvoiceAgeDays ?? 0,
                creditDays: credit.creditDays ?? 0,
              })
      }
    />
  );
}
