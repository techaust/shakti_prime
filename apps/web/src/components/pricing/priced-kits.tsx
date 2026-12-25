'use client';

import type { ListPricedKitsInput, PricedKitPageDto, PricedKitRowDto } from '@shakti/contracts';
import type { DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { listPricedKits } from '../../actions/pricing';
import { formatDate } from '../../screens/format';
import { PRICES, recordHref } from '../../screens/prices';
import { CatalogueGrid } from '../catalogue/catalogue-grid';
import { CodeUnder, codeColumn, RecordLink } from '../catalogue/record-link';
import { useAddressGrid } from '../catalogue/use-address-grid';
import { useCatalogueText } from '../catalogue/use-spec-text';
import { StockCell, useTierColumns } from './price-cells';

/** The kits with what each holds, what each tier asks for them, and whether one can be made. */
export function PricedKits({
  first,
  input,
}: {
  first: PricedKitPageDto;
  input: ListPricedKitsInput;
}) {
  const t = useTranslations('catalogue');
  const words = useTranslations('priceMaster');
  const text = useCatalogueText();
  const tiers = useTierColumns<PricedKitRowDto>(first.tiers);
  const grid = useAddressGrid<PricedKitRowDto>({
    first,
    asked: JSON.stringify(input),
    read: (more) => listPricedKits({ ...input, ...more }),
  });
  const columns: DataGridColumn<PricedKitRowDto>[] = [
    {
      id: 'name',
      header: t('columns.kit'),
      sortable: true,
      primary: true,
      className: 'md:min-w-48',
      cell: (r) => (
        <RecordLink
          href={recordHref(PRICES, 'kits', r.kitId)}
          name={r.name}
          under={
            <CodeUnder code={r.sku}>
              {r.holds
                .map((h) =>
                  words('holds', { name: h.name, qty: text.quantity(h.unit, Number(h.qty)) }),
                )
                .join(', ')}
            </CodeUnder>
          }
        />
      ),
    },
    codeColumn(t('columns.sku'), (r) => r.sku),
    ...(first.stockShown === 'none'
      ? []
      : [
          {
            id: 'stock',
            header: words('columns.made'),
            phoneLabel: null,
            cell: (r: PricedKitRowDto) => <StockCell stock={r.stock} kind="kit" />,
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
  const narrowed = input.q !== undefined || input.notPriced === true || input.notSold === true;
  return (
    <CatalogueGrid
      screen="catalogue_kits"
      caption={words('kitsCaption')}
      columns={columns}
      rowKey={(r) => r.kitId}
      empty={t(narrowed ? 'kitsNoMatch' : 'kitsEmpty')}
      grid={grid}
    />
  );
}
