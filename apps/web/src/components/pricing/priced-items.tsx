'use client';

import type { ListPricedItemsInput, PricedItemPageDto, PricedItemRowDto } from '@shakti/contracts';
import type { DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { listPricedItems } from '../../actions/pricing';
import { formatDate } from '../../screens/format';
import { PRICES, recordHref } from '../../screens/prices';
import { CatalogueGrid } from '../catalogue/catalogue-grid';
import { CodeUnder, codeColumn, RecordLink } from '../catalogue/record-link';
import { useAddressGrid } from '../catalogue/use-address-grid';
import { useCatalogueText } from '../catalogue/use-spec-text';
import { StockCell, useTierColumns } from './price-cells';

/** The items with what each tier asks for them today and, for one company, whether it is there. */
export function PricedItems({
  first,
  input,
}: {
  first: PricedItemPageDto;
  input: ListPricedItemsInput;
}) {
  const t = useTranslations('catalogue');
  const words = useTranslations('priceMaster');
  const text = useCatalogueText();
  const tiers = useTierColumns<PricedItemRowDto>(first.tiers);
  const grid = useAddressGrid<PricedItemRowDto>({
    first,
    asked: JSON.stringify(input),
    read: (more) => listPricedItems({ ...input, ...more }),
  });
  const columns: DataGridColumn<PricedItemRowDto>[] = [
    {
      id: 'name',
      header: t('columns.name'),
      sortable: true,
      primary: true,
      className: 'md:min-w-48',
      cell: (r) => (
        <RecordLink
          href={recordHref(PRICES, 'items', r.itemId)}
          name={r.name}
          under={<CodeUnder code={r.sku}>{text.unit(r.unit)}</CodeUnder>}
        />
      ),
    },
    codeColumn(t('columns.sku'), (r) => r.sku),
    ...(first.stockShown === 'none'
      ? []
      : [
          {
            id: 'stock',
            header: words('columns.stock'),
            phoneLabel: null,
            cell: (r: PricedItemRowDto) => <StockCell stock={r.stock} kind="item" />,
          },
        ]),
    ...tiers,
    {
      id: 'updated',
      header: t('columns.updated'),
      sortable: true,
      hideOnPhone: true,
      cell: (r) => <time dateTime={r.updatedAt}>{formatDate(r.updatedAt)}</time>,
    },
  ];
  const narrowed =
    input.q !== undefined ||
    input.category !== undefined ||
    input.notPriced === true ||
    input.notSold === true;
  return (
    <CatalogueGrid
      screen="catalogue_items"
      caption={words('itemsCaption')}
      columns={columns}
      rowKey={(r) => r.itemId}
      empty={t(narrowed ? 'itemsNoMatch' : 'itemsEmpty')}
      grid={grid}
    />
  );
}
