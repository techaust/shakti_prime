'use client';

import type { ItemDto, ItemPageDto, ListItemsInput } from '@shakti/contracts';
import { StatusBadge, type DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { listItems } from '../../actions/catalogue';
import { formatDate } from '../../screens/format';
import { CATALOGUE, recordHref } from '../../screens/prices';
import { CatalogueGrid } from './catalogue-grid';
import { CodeUnder, codeColumn, RecordLink } from './record-link';
import { keptOrder, useAddressGrid } from './use-address-grid';
import { useCatalogueText } from './use-spec-text';

/** The items for whoever keeps the catalogue: what each is, and whether it is still sold. */
export function KeptItems({ first, input }: { first: ItemPageDto; input: ListItemsInput }) {
  const t = useTranslations('catalogue');
  const text = useCatalogueText();
  const grid = useAddressGrid<ItemDto>({
    first,
    asked: JSON.stringify(input),
    read: ({ sort, ...more }) =>
      listItems({ ...input, ...more, ...(sort === undefined ? {} : { sort: keptOrder(sort) }) }),
  });
  const columns: DataGridColumn<ItemDto>[] = [
    {
      id: 'name',
      header: t('columns.name'),
      sortable: true,
      primary: true,
      className: 'md:min-w-48',
      cell: (r) => (
        <RecordLink
          href={recordHref(CATALOGUE, 'items', r.id)}
          name={r.name}
          under={<CodeUnder code={r.sku}>{text.unit(r.unit)}</CodeUnder>}
        />
      ),
    },
    codeColumn(t('columns.sku'), (r) => r.sku),
    {
      id: 'category',
      header: t('columns.category'),
      phoneLabel: null,
      cell: (r) => text.category(r.category),
    },
    { id: 'hsn', header: t('columns.hsn'), numeric: true, phonePlace: 'line', cell: (r) => r.hsn },
    {
      id: 'status',
      header: t('columns.status'),
      phonePlace: 'end',
      phoneLabel: null,
      cell: (r) => (
        <StatusBadge tone={r.isActive ? 'success' : 'neutral'}>
          {t(r.isActive ? 'status.active' : 'status.archived')}
        </StatusBadge>
      ),
    },
    {
      id: 'updated',
      header: t('columns.updated'),
      sortable: true,
      hideOnPhone: true,
      cell: (r) => <time dateTime={r.updatedAt}>{formatDate(r.updatedAt)}</time>,
    },
  ];
  const searched = input.q !== undefined || input.category !== undefined;
  return (
    <CatalogueGrid
      screen="catalogue_items"
      caption={t('itemsCaption')}
      columns={columns}
      rowKey={(r) => r.id}
      empty={t(searched ? 'itemsNoMatch' : 'itemsEmpty')}
      grid={grid}
    />
  );
}
