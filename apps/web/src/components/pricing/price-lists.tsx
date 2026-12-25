import type { PriceListOverviewDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import { formatDate } from '../../screens/format';
import { listNameOf } from '../../screens/price-words';
import { PRICE_LIST_TONE, priceListHref } from '../../screens/prices';
import { RecordLink } from '../catalogue/record-link';

type Row = PriceListOverviewDto['lists'][number];

/** The price lists, the drafts first: whose each is, from when until when, and what it leaves out. */
export async function PriceLists({
  lists,
  companies,
}: {
  lists: readonly Row[];
  companies: Readonly<Record<number, string>>;
}) {
  const t = await getTranslations('priceMaster');
  const day = (value: string | null, none: string) =>
    value === null ? none : <time dateTime={value}>{formatDate(value)}</time>;
  return (
    <PlainTable<Row>
      caption={t('listsPage.caption')}
      rows={lists}
      rowKey={(l) => l.id}
      columns={[
        {
          id: 'list',
          header: t('listsPage.columns.list'),
          primary: true,
          cell: (l) => (
            <RecordLink
              href={priceListHref(l.id)}
              name={listNameOf(t, l, companies)}
              under={t('listsPage.version', { version: l.version })}
            />
          ),
        },
        {
          id: 'state',
          header: t('listsPage.columns.state'),
          phonePlace: 'end',
          phoneLabel: null,
          cell: (l) => (
            <StatusBadge tone={PRICE_LIST_TONE[l.state]}>{t(`state.${l.state}`)}</StatusBadge>
          ),
        },
        {
          id: 'from',
          header: t('listsPage.columns.from'),
          numeric: true,
          cell: (l) => day(l.effectiveFrom, ''),
        },
        {
          id: 'to',
          header: t('listsPage.columns.to'),
          numeric: true,
          cell: (l) => day(l.effectiveTo, t('listsPage.noEnd')),
        },
        {
          id: 'priced',
          header: t('listsPage.columns.priced'),
          phoneLabel: null,
          cell: (l) =>
            l.notPriced === null
              ? null
              : l.notPriced === 0
                ? t('listsPage.allPriced')
                : t('listsPage.notPriced', { count: l.notPriced }),
        },
      ]}
    />
  );
}
