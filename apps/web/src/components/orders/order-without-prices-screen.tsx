'use client';

import type {
  ExtendAuthority,
  HubDto,
  LineAvailabilityDto,
  OrderLineWithoutPricesDto,
  OrderWithoutPricesDto,
  ReservationListDto,
} from '@shakti/contracts';
import { Button, CardList, StatusBadge } from '@shakti/ui';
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
      <Items lines={order.lines} availability={availability} />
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

/** The items and quantities to pack: a table, and a card per line on a phone. */
function Items({
  lines,
  availability,
}: {
  lines: readonly OrderLineWithoutPricesDto[];
  availability: LineAvailabilityDto | undefined;
}) {
  const caption = useTranslations('orders.page')('linesCaption');
  const t = useTranslations('quotes.page.lineColumns');
  const stock = useTranslations('holds.availability');
  const byPosition = availabilityByPosition(availability);
  const inStock = (line: OrderLineWithoutPricesDto) => (
    <AvailabilityValue line={byPosition.get(line.position)} />
  );
  const name = (line: OrderLineWithoutPricesDto) => (
    <>
      <span className="block break-words">{line.description}</span>
      <span className="text-text-muted block text-xs font-normal">{line.sku}</span>
    </>
  );
  return (
    <>
      <CardList
        label={caption}
        items={lines.map((line) => ({
          key: line.id,
          title: name(line),
          fields: [
            { id: 'position', label: t('position'), value: line.position, numeric: true },
            { id: 'quantity', label: t('quantity'), value: plainQuantity(line.qty), numeric: true },
            ...(availability === undefined
              ? []
              : [{ id: 'stock', label: stock('column'), value: inStock(line) }]),
          ],
        }))}
      />
      <div
        role="region"
        aria-label={caption}
        tabIndex={0}
        className="border-border hidden overflow-x-auto rounded-lg border md:block"
      >
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-surface-2 text-text-muted text-left">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                {t('position')}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {t('item')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('quantity')}
              </th>
              {availability === undefined ? null : (
                <th scope="col" className="px-3 py-2 font-medium">
                  {stock('column')}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.id} className="border-border border-t align-top">
                <td className="px-3 py-2 tabular-nums">{line.position}</td>
                <td className="px-3 py-2">{name(line)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{plainQuantity(line.qty)}</td>
                {availability === undefined ? null : <td className="px-3 py-2">{inStock(line)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
