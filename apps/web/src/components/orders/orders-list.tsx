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
import { Day, dayValues } from '../sales-lists/day';
import { PagedRows } from '../sales-lists/paged-rows';
import { ShortRows } from '../sales-lists/short-rows';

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
  const name = (r: Row) => (
    <Link
      data-opens-row
      href={orderHref(r.entityId, r.id)}
      className="hover:text-accent-text max-md:min-h-control-phone max-md:-my-2 inline-flex items-center font-semibold underline-offset-4 hover:underline"
    >
      {r.customerName}
    </Link>
  );
  const which = (r: Row) => (
    <span className="text-text-muted text-body-dense block font-normal">
      <span className="tabular-nums">{r.soNo}</span>
      {companies === undefined ? null : <span className="block">{companies[r.entityId]}</span>}
    </span>
  );
  const stands = (r: Row) => {
    const { tone, key } = orderBadge(r);
    return (
      <>
        <StatusBadge tone={tone}>{t(`${key}.badge`)}</StatusBadge>
        <span className="text-text-muted text-body-dense block pt-0.5">{t(`${key}.who`)}</span>
      </>
    );
  };
  const since = (r: Row) => {
    const waited = waiting ? waitedFor(r, now) : undefined;
    if (waited === undefined) return <Day at={r.createdAt} />;
    const day = formatDate(waited.since);
    return (
      <time dateTime={waited.since} className="tabular-nums">
        {t('days', { days: waited.days })}
        <span className="text-text-muted text-body-dense block">
          {waited.confirmed ? t('confirmedOn', { day }) : day}
        </span>
      </time>
    );
  };
  /** The same in one line, on a phone. */
  const sinceRow = (r: Row) => {
    const waited = waiting ? waitedFor(r, now) : undefined;
    if (waited === undefined) return t.rich('madeRow', dayValues(r.createdAt));
    return t.rich(waited.confirmed ? 'confirmedRow' : 'waitsRow', dayValues(waited.since));
  };
  const total = (r: Row) => (r.grandTotal === undefined ? '' : formatRupees(r.grandTotal));
  const columns: PlainTableColumn<Row>[] = [
    {
      id: 'customer',
      header: t('columns.customer'),
      primary: true,
      cell: (r) => (
        <>
          {name(r)}
          {which(r)}
        </>
      ),
    },
    { id: 'waits', header: t(waiting ? 'columns.waits' : 'columns.stands'), cell: stands },
    { id: 'since', header: t(waiting ? 'columns.since' : 'columns.made'), cell: since },
    ...(withoutPrices
      ? []
      : [
          {
            id: 'total',
            header: t('columns.total'),
            align: 'end' as const,
            numeric: true,
            cell: total,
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
        <ShortRows
          label={t('title')}
          rows={rows}
          rowKey={(r) => r.id}
          name={name}
          amount={withoutPrices ? undefined : total}
          under={(r) => (
            <>
              {which(r)}
              {stands(r)}
              <span>{sinceRow(r)}</span>
            </>
          )}
        >
          <PlainTable caption={t('title')} columns={columns} rows={rows} rowKey={(r) => r.id} />
        </ShortRows>
      )}
    </PagedRows>
  );
}
