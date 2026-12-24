'use client';

import { DataGrid, EmptyState, type DataGridColumn } from '@shakti/ui';
import { PhoneSort } from '@shakti/ui/phone-sort';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { FailureMessage } from '../screens/failure';
import { ViewsMenu } from '../screens/views-menu';
import type { useAddressGrid } from './use-address-grid';

/** Every order the headings give, for a phone, whose cards have none to press. */
const PHONE_ORDERS = [
  { columnId: 'name', direction: 'asc', key: 'name' },
  { columnId: 'name', direction: 'desc', key: 'nameBack' },
  { columnId: 'code', direction: 'asc', key: 'code' },
  { columnId: 'code', direction: 'desc', key: 'codeBack' },
  { columnId: 'updated', direction: 'desc', key: 'changed' },
  { columnId: 'updated', direction: 'asc', key: 'changedBack' },
] as const;

/**
 * The grid of items or of kits: the person's own columns, row height and order, kept in a saved
 * view, over the rows the address asks for.
 */
export function CatalogueGrid<Row>({
  screen,
  caption,
  columns,
  rowKey,
  empty,
  grid,
}: {
  screen: 'catalogue_items' | 'catalogue_kits';
  caption: string;
  columns: readonly DataGridColumn<Row>[];
  rowKey: (row: Row) => string;
  /** Why there is no row: none yet, or none that matches. */
  empty: ReactNode;
  grid: ReturnType<typeof useAddressGrid<Row>>;
}) {
  const t = useTranslations('catalogue');
  const common = useTranslations('common');
  const { view, rows, failure, loading, loadMore } = grid;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <FailureMessage failure={failure} />
      <DataGrid
        caption={caption}
        columns={columns}
        rows={rows}
        rowKey={rowKey}
        loading={loading}
        {...view.grid}
        toolbar={
          <>
            <PhoneSort
              label={t('order.label')}
              ownOrder={t('order.own')}
              orders={PHONE_ORDERS.map(({ key, ...order }) => ({
                ...order,
                text: t(`order.${key}`),
              }))}
              sort={view.grid.sort}
              onSortChange={view.grid.onSortChange}
            />
            <ViewsMenu
              screen={screen}
              current={view.settings}
              standard={view.standard}
              onApply={view.apply}
            />
          </>
        }
        empty={failure === undefined ? <EmptyState message={empty} /> : null}
        loadMore={loadMore === undefined ? undefined : { label: common('loadMore'), ...loadMore }}
      />
    </div>
  );
}
