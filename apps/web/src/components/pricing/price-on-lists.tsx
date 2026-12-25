import type { PriceListDto, PricesOnListsDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDate } from '../../screens/format';
import { ownerOf, tierNameOf, tiersInOrder } from '../../screens/price-words';
import { priceListHref } from '../../screens/prices';
import { PriceCell } from './price-cells';

type Waiting = PriceListDto & { price: string | null };

/**
 * What an item or a kit costs on each tier today and whose list says so, with every price that
 * waits: on a draft, or on a list that starts later.
 */
export async function PriceOnLists({
  prices,
  companies,
}: {
  prices: PricesOnListsDto;
  companies: Readonly<Record<number, string>>;
}) {
  const t = await getTranslations('priceMaster');
  const waiting = (tierCode: string): Waiting[] =>
    prices.lists
      .filter((l) => l.tierCode === tierCode && l.state !== 'live' && l.price !== null)
      .toSorted((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  return (
    <PlainTable
      caption={t('onLists.caption')}
      rows={tiersInOrder(prices.today)}
      rowKey={(tier) => tier.tierId}
      columns={[
        {
          id: 'tier',
          header: t('onLists.columns.tier'),
          primary: true,
          cell: (tier) => <span className="font-semibold">{tierNameOf(t, tier)}</span>,
        },
        {
          id: 'whose',
          header: t('onLists.columns.whose'),
          phoneLabel: null,
          cell: (tier) =>
            tier.priceListId === null ? (
              <span className="text-text-muted">{t('onLists.noList')}</span>
            ) : (
              ownerOf(t, { entityId: tier.listEntityId }, companies)
            ),
        },
        {
          id: 'today',
          header: t('onLists.columns.today'),
          phonePlace: 'end',
          align: 'end',
          numeric: true,
          cell: (tier) => <PriceCell price={tier.price} />,
        },
        {
          id: 'next',
          header: t('onLists.columns.next'),
          phonePlace: 'own',
          align: 'end',
          numeric: true,
          cell: (tier) => {
            const next = waiting(tier.tierCode);
            return next.length === 0 ? (
              <span className="text-text-muted font-normal">{t('onLists.noChange')}</span>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {next.map((l) => (
                  <li key={l.id}>
                    <span className="block">
                      <PriceCell price={l.price} />
                    </span>
                    <Link
                      href={priceListHref(l.id)}
                      className="text-text-muted hover:text-text text-body-dense max-md:min-h-control-phone block content-center font-normal underline-offset-4 hover:underline"
                    >
                      {t(l.state === 'draft' ? 'onLists.draftFrom' : 'onLists.from', {
                        from: formatDate(l.effectiveFrom),
                        company: ownerOf(t, l, companies),
                      })}
                    </Link>
                  </li>
                ))}
              </ul>
            );
          },
        },
      ]}
    />
  );
}
