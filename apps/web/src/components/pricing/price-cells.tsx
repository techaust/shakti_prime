'use client';

import type { AvailabilityStatus, OneInStockDto, TierListDto } from '@shakti/contracts';
import { StatusBadge, type DataGridColumn, type StatusTone } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { formatCount, formatRupees } from '../../screens/format';
import { tierNameOf } from '../../screens/price-words';

const STOCK_TONE: Record<AvailabilityStatus, StatusTone> = {
  covered: 'success',
  partly_covered: 'warning',
  short: 'neutral',
};

/** A price, or that there is none: an empty place would read as a price of nothing. */
export function PriceCell({ price }: { price: string | null | undefined }) {
  const t = useTranslations('priceMaster');
  return price === null || price === undefined ? (
    <span className="text-text-muted font-normal">{t('notPriced')}</span>
  ) : (
    formatRupees(price)
  );
}

/** One column for each tier in use, with the price in force on it. */
export function useTierColumns<Row extends { prices: readonly (string | null)[] }>(
  tiers: readonly TierListDto[],
): DataGridColumn<Row>[] {
  const t = useTranslations('priceMaster');
  return tiers.map((tier, i) => ({
    id: `tier_${tier.tierCode}`,
    header: tierNameOf(t, tier),
    align: 'end',
    numeric: true,
    cell: (row) => <PriceCell price={row.prices[i]} />,
  }));
}

/** How many are free, for a reader of stock, or only whether there is any. */
export function StockCell({ stock, kind }: { stock: OneInStockDto | null; kind: 'item' | 'kit' }) {
  const t = useTranslations('priceMaster.stock');
  if (stock === null) return <span className="text-text-muted">{t('notKept')}</span>;
  const tone = STOCK_TONE[stock.status];
  if (stock.free !== null && Number(stock.free) > 0) {
    const free = Number(stock.free);
    return (
      <StatusBadge tone={tone} className="tabular-nums">
        {t(kind === 'item' ? 'free' : 'made', { count: formatCount(free) })}
      </StatusBadge>
    );
  }
  return <StatusBadge tone={tone}>{t(`${kind}.${stock.status}`)}</StatusBadge>;
}
