'use client';

import type {
  ExtendAuthority,
  HubDto,
  LineAvailabilityDto,
  OrderLineWithoutPricesDto,
  OrderWithoutPricesDto,
  ReservationListDto,
} from '@shakti/contracts';
import { Button, DataGrid, StatusBadge, type DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../screens/format';
import { ORDER_STATE_TONE } from '../../screens/orders';
import { plainQuantity } from '../../screens/quotes';
import { AvailabilityValue, availabilityByPosition } from '../inventory/availability';
import { Page } from '../shell/page';

const ReservationsPanel = dynamic(() =>
  import('../inventory/reservations-panel').then((m) => m.ReservationsPanel),
);

/**
 * The order page for whoever sends the goods and may not read the order in full: what to pack,
 * where it goes, what it waits for and its held stock, with its dispatches and returns below. The
 * order arrives without a price, its quote or its lead, so none can be on the page or in its source.
 */
export function OrderWithoutPricesScreen({
  order,
  company,
  availability,
  stock,
  children,
}: {
  order: OrderWithoutPricesDto;
  company: string;
  /** Each line's availability, as the reader may see it. */
  availability: LineAvailabilityDto | undefined;
  /** The order's holds, for a reader of stock, with the changes the reader may make. */
  stock:
    | {
        reservations: ReservationListDto;
        hubs: readonly HubDto[];
        extendAuthority: ExtendAuthority | null;
        canAdjust: boolean;
      }
    | undefined;
  /** The order's dispatches and returns. */
  children?: ReactNode;
}) {
  const t = useTranslations('orders');
  const columnWords = useTranslations('quotes.page.lineColumns');
  const stockWords = useTranslations('holds.availability');
  const byPosition = availabilityByPosition(availability);
  const columns: DataGridColumn<OrderLineWithoutPricesDto>[] = [
    {
      id: 'item',
      header: columnWords('item'),
      primary: true,
      cell: (l) => (
        <span className="flex flex-col">
          <span className="break-words">{l.description}</span>
          <span className="text-text-muted text-xs font-normal">{l.sku}</span>
        </span>
      ),
    },
    {
      id: 'quantity',
      header: columnWords('quantity'),
      numeric: true,
      cell: (l) => plainQuantity(l.qty),
    },
  ];
  if (availability !== undefined) {
    columns.push({
      id: 'stock',
      header: stockWords('column'),
      cell: (l) => <AvailabilityValue line={byPosition.get(l.position)} />,
    });
  }
  const details: [string, ReactNode][] = [
    [t('columns.company'), company],
    [
      t('page.madeOn'),
      <time key="made" dateTime={order.createdAt}>
        {formatDateTime(order.createdAt)}
      </time>,
    ],
    ...(order.addressLines.length === 0
      ? []
      : ([[t('page.goesTo'), order.addressLines.join(', ')]] as [string, ReactNode][])),
  ];
  return (
    <Page
      width="detail"
      title={order.soNo}
      description={
        <span className="flex flex-wrap items-center gap-2">
          {order.creditHeld ? (
            <StatusBadge tone="warning">{t('heldForCredit')}</StatusBadge>
          ) : (
            <StatusBadge tone={ORDER_STATE_TONE[order.state]}>
              {t(`state.${order.state}`)}
            </StatusBadge>
          )}
          {order.customerName}
        </span>
      }
      actions={
        <Button asChild variant="secondary">
          <Link href="/orders">{t('page.back')}</Link>
        </Button>
      }
    >
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {details.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-text-muted text-sm">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {order.waits.length === 0 ? null : (
        <section aria-labelledby="order-waits" className="flex flex-col gap-2">
          <h2 id="order-waits" className="text-h3">
            {t('waits.heading')}
          </h2>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {order.waits.map((wait) => (
              <li key={wait}>{t(`waits.${wait}`)}</li>
            ))}
          </ul>
        </section>
      )}
      <DataGrid
        caption={t('page.linesCaption')}
        columns={columns}
        rows={order.lines}
        rowKey={(l) => l.id}
        empty={null}
      />
      {stock === undefined || order.state === 'draft' || order.state === 'cancelled' ? null : (
        <ReservationsPanel
          entityId={order.entityId}
          scope={{ orderId: order.id }}
          initial={stock.reservations}
          hubs={stock.hubs}
          extendAuthority={stock.extendAuthority}
          canAdjust={stock.canAdjust}
        />
      )}
      {children}
    </Page>
  );
}
