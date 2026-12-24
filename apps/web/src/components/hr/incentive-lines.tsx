import type { IncentiveStatementDto, IncentiveStatementLineDto } from '@shakti/contracts';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import { formatRupees } from '../../screens/format';
import { unitsText } from '../../screens/incentives';

/**
 * How a month's incentive was worked out: each result with what was done against the target, what
 * one of it paid, what it earned and what of it was released to be paid. The amounts are the ledger's own.
 */
export async function IncentiveLines({
  statement: { lines, totals },
  caption,
}: {
  statement: Pick<IncentiveStatementDto, 'lines' | 'totals'>;
  caption: string;
}) {
  const t = await getTranslations('incentiveMonth.lines');
  const metrics = await getTranslations('incentives.metric');
  const note = (l: IncentiveStatementLineDto): string | null => {
    if (l.outcome !== 'earned') return t(`outcome.${l.outcome}`);
    if (l.state === 'withdrawn' || l.state === 'cancelled') return t(`state.${l.state}`);
    if (l.settledByCreditNote && l.state === 'accrued') return t('creditNote');
    if (l.state === 'accrued' && l.releaseOn !== null) return t(`waits.${l.releaseOn}`);
    return null;
  };
  const columns: PlainTableColumn<IncentiveStatementLineDto>[] = [
    {
      id: 'for',
      header: t('for'),
      primary: true,
      cell: (l) => {
        const under = note(l);
        return (
          <>
            <span className="font-medium">
              {l.metric === null ? t('commission') : metrics(l.metric)}
            </span>
            {under === null ? null : (
              <span className="text-text-muted text-body-dense block font-normal">{under}</span>
            )}
          </>
        );
      },
    },
    {
      id: 'done',
      header: t('done'),
      cell: (l) => (
        <>
          {l.actual === null || l.target === null ? null : (
            <span className="block">
              {t('ofTarget', { actual: unitsText(l.actual), target: unitsText(l.target) })}
            </span>
          )}
          {l.orderNo === null ? null : (
            <span className="text-text-muted text-body-dense block">
              {l.metric === 'kw' && l.measure !== null
                ? t('orderKw', { number: l.orderNo, kw: unitsText(l.measure) })
                : t('order', { number: l.orderNo })}
            </span>
          )}
        </>
      ),
    },
    {
      id: 'each',
      header: t('each'),
      align: 'end',
      numeric: true,
      cell: (l) =>
        l.rate === null ? null : (
          <>
            {formatRupees(l.rate)}
            {l.slabPct === null ? null : (
              <span className="text-text-muted text-body-dense block">
                {t('slab', { pct: unitsText(l.slabPct) })}
              </span>
            )}
          </>
        ),
    },
    {
      id: 'earned',
      header: t('earned'),
      phonePlace: 'end',
      align: 'end',
      numeric: true,
      cell: (l) => <span className="font-medium">{formatRupees(l.amount)}</span>,
    },
    {
      id: 'released',
      header: t('released'),
      align: 'end',
      numeric: true,
      cell: (l) =>
        l.state === 'released' ? formatRupees(l.amount) : l.outcome === 'earned' ? t('notYet') : '',
    },
  ];
  return (
    <PlainTable
      caption={caption}
      columns={columns}
      rows={lines}
      rowKey={(l) => l.accrualId}
      foot={{
        label: t('total'),
        values: { earned: formatRupees(totals.earned), released: formatRupees(totals.released) },
      }}
    />
  );
}
