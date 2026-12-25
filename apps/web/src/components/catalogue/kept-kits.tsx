'use client';

import type { KitDto, KitPageDto, ListKitsInput } from '@shakti/contracts';
import { StatusBadge, type DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { listKits } from '../../actions/catalogue';
import { formatCount, formatDate } from '../../screens/format';
import { CATALOGUE, recordHref } from '../../screens/prices';
import { CatalogueGrid } from './catalogue-grid';
import { CodeUnder, codeColumn, RecordLink } from './record-link';
import { keptOrder, useAddressGrid } from './use-address-grid';

/** The kits for whoever keeps the catalogue: how many items each holds, and whether it is sold. */
export function KeptKits({ first, input }: { first: KitPageDto; input: ListKitsInput }) {
  const t = useTranslations('catalogue');
  const grid = useAddressGrid<KitDto>({
    first,
    asked: JSON.stringify(input),
    read: ({ sort, ...more }) =>
      listKits({ ...input, ...more, ...(sort === undefined ? {} : { sort: keptOrder(sort) }) }),
  });
  const columns: DataGridColumn<KitDto>[] = [
    {
      id: 'name',
      header: t('columns.kit'),
      sortable: true,
      primary: true,
      className: 'md:min-w-48',
      cell: (r) => (
        <RecordLink
          href={recordHref(CATALOGUE, 'kits', r.id)}
          name={r.name}
          under={<CodeUnder code={r.sku} />}
        />
      ),
    },
    codeColumn(t('columns.sku'), (r) => r.sku),
    {
      id: 'components',
      header: t('columns.components'),
      numeric: true,
      align: 'end',
      cell: (r) => formatCount(r.componentCount),
    },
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
  return (
    <CatalogueGrid
      screen="catalogue_kits"
      caption={t('kitsCaption')}
      columns={columns}
      rowKey={(r) => r.id}
      empty={t(input.q === undefined ? 'kitsEmpty' : 'kitsNoMatch')}
      grid={grid}
    />
  );
}
