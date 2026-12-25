'use client';

import type { QuoteTotalsDto, SupplyKind } from '@shakti/contracts';
import type { CardField } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { formatRupees } from '../../screens/format';

/** What the amounts of a quote or an order add up to, as the server worked it out. */
export function SalesTotals({
  totals,
  supplyKind,
  more = [],
}: {
  totals: QuoteTotalsDto;
  supplyKind: SupplyKind;
  /** What stands under the total: until when it holds. */
  more?: readonly CardField[];
}) {
  const t = useTranslations('quotes.lines');
  const amount = (id: string, label: string, value: string): CardField => ({
    id,
    label,
    value: formatRupees(value),
    numeric: true,
  });
  return (
    <Facts
      items={[
        amount('subtotal', t('beforeGst'), totals.subtotal),
        ...(supplyKind === 'intra'
          ? [amount('cgst', t('cgst'), totals.cgst), amount('sgst', t('sgst'), totals.sgst)]
          : [amount('igst', t('igst'), totals.igst)]),
        ...(Number(totals.roundOff) === 0
          ? []
          : [amount('roundOff', t('roundOff'), totals.roundOff)]),
        {
          id: 'total',
          label: t('total'),
          value: <BigAmount>{formatRupees(totals.grandTotal)}</BigAmount>,
          numeric: true,
        },
        ...more,
      ]}
    />
  );
}

/** The one amount a person looks for. */
export function BigAmount({ children }: { children: ReactNode }) {
  return <span className="text-h2 font-semibold">{children}</span>;
}
