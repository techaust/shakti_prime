import type { PricesOnListsDto, StockBalanceRowDto } from '@shakti/contracts';
import { Facts } from '@shakti/ui/facts';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatCount } from '../../screens/format-count';
import { StockCell } from './price-cells';

/**
 * Whether an item, or enough for a kit, is there to sell in the company shown: how many are free and
 * in which bins for a reader of stock, and only whether there is any for a person who may quote.
 */
export async function FreeToSell({
  kind,
  prices: { stock, stockShown },
  bins,
  binsHidden = false,
  stockPage,
  chooseCompany,
}: {
  kind: 'item' | 'kit';
  prices: Pick<PricesOnListsDto, 'stock' | 'stockShown'>;
  /** Where it lies; not known when the stock could not be read. */
  bins?: readonly StockBalanceRowDto[] | undefined;
  /** A stock count is going on, and its counter does not see what the BOS holds there. */
  binsHidden?: boolean | undefined;
  /** The item's own page in Stock, for its readers. */
  stockPage?: Route | undefined;
  /** The person shows several companies, and stock is a company's. */
  chooseCompany: boolean;
}) {
  if (stockShown === 'none' && !chooseCompany) return null;
  const t = await getTranslations('priceMaster');
  const free = (bins ?? []).filter((b) => b.free !== null && Number(b.free) > 0);
  return (
    <section
      aria-labelledby="free-to-sell"
      className="border-border flex flex-col gap-3 rounded-xl border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="free-to-sell" className="text-h3">
          {t(kind === 'item' ? 'columns.stock' : 'columns.made')}
        </h2>
        {chooseCompany ? null : <StockCell stock={stock} kind={kind} />}
      </div>
      {chooseCompany ? <p className="text-text-muted">{t('stock.chooseCompany')}</p> : null}
      {free.length === 0 ? null : (
        <Facts
          items={free.map((b) => ({
            id: b.binId,
            label: t('stock.bin', { hub: b.hubName, bin: b.binCode }),
            value: formatCount(Number(b.free)),
            numeric: true,
          }))}
        />
      )}
      {binsHidden ? <p className="text-text-muted">{t('stock.counting')}</p> : null}
      {stockPage === undefined ? null : (
        <Link
          href={stockPage}
          className="text-accent-text max-md:min-h-control-phone inline-flex items-center self-start font-medium underline-offset-4 hover:underline"
        >
          {t('stock.open')}
        </Link>
      )}
    </section>
  );
}
