'use client';

import type {
  ListOrderViewInput,
  OrderViewPageDto,
  OrderViewPageWithoutPricesDto,
  OrderViewRowDto,
  OrderViewRowWithoutPricesDto,
} from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { listOrderView, listOrderViewWithoutPrices } from '../../actions/orders';
import { formatDate, formatRupees } from '../../screens/format';
import { orderBadge, waitedFor } from '../../screens/order-list';
import { orderHref } from '../../screens/orders';
import { PagedRows } from '../sales-lists/paged-rows';

/** A row as the list was read: in full, or as whoever sends the goods reads it. */
type Row = OrderViewRowWithoutPricesDto & Partial<Pick<OrderViewRowDto, 'grandTotal'>>;

/**
 * The orders of one view of `/orders`: whose each is, what it waits for and who moves it on, since
 * when, and its total. The name opens the order. Whoever sends the goods without reading the orders
 * in full gets rows with no total in them, and no column for one.
 */
export function OrdersList({
  first,
  input,
  withoutPrices,
  now,
  companies,
}: {
  first: OrderViewPageDto | OrderViewPageWithoutPricesDto;
  /** What the first page was read for; the next ones are read for the same. */
  input: ListOrderViewInput;
  /** The rows are the dispatcher's (`seesOrdersWithoutPrices()`). */
  withoutPrices: boolean;
  /** When the page was drawn, so that "today" is the same on the server and here. */
  now: string;
  /** The companies by their number, while several are shown together. */
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = useTranslations('orders.list');
  const waiting = input.view === 'attention';
  const columns: PlainTableColumn<Row>[] = [
    {
      id: 'customer',
      header: t('columns.customer'),
      primary: true,
      cell: (r) => (
        <>
          <Link
            data-opens-row
            href={orderHref(r.entityId, r.id)}
            className="hover:text-accent-text max-md:min-h-control-phone max-md:-my-2 inline-flex items-center font-semibold underline-offset-4 hover:underline"
          >
            {r.customerName}
          </Link>
          <span className="text-text-muted text-body-dense block font-normal">
            <span className="tabular-nums">{r.soNo}</span>
            {companies === undefined ? null : (
              <span className="block">{companies[r.entityId]}</span>
            )}
          </span>
        </>
      ),
    },
    {
      id: 'waits',
      header: t(waiting ? 'columns.waits' : 'columns.stands'),
      cell: (r) => {
        const { tone, key } = orderBadge(r);
        return (
          <>
            <StatusBadge tone={tone}>{t(`${key}.badge`)}</StatusBadge>
            <span className="text-text-muted text-body-dense block pt-0.5">{t(`${key}.who`)}</span>
          </>
        );
      },
    },
    {
      id: 'since',
      header: t(waiting ? 'columns.since' : 'columns.made'),
      cell: (r) => {
        const waited = waiting ? waitedFor(r, now) : undefined;
        if (waited === undefined) {
          return (
            <time dateTime={r.createdAt} className="tabular-nums">
              {formatDate(r.createdAt)}
            </time>
          );
        }
        const day = formatDate(waited.since);
        return (
          <time dateTime={waited.since} className="tabular-nums">
            {t('days', { days: waited.days })}
            <span className="text-text-muted text-body-dense block">
              {waited.confirmed ? t('confirmedOn', { day }) : day}
            </span>
          </time>
        );
      },
    },
    ...(withoutPrices
      ? []
      : [
          {
            id: 'total',
            header: t('columns.total'),
            align: 'end' as const,
            numeric: true,
            cell: (r: Row) => (r.grandTotal === undefined ? '' : formatRupees(r.grandTotal)),
          },
        ]),
  ];
  return (
    <PagedRows<Row>
      first={first}
      more={(cursor) =>
        withoutPrices
          ? listOrderViewWithoutPrices({ ...input, cursor })
          : listOrderView({ ...input, cursor })
      }
    >
      {(rows) => (
        <PlainTable caption={t('title')} columns={columns} rows={rows} rowKey={(r) => r.id} />
      )}
    </PagedRows>
  );
}
