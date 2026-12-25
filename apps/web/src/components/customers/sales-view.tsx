import type {
  AccountLoanRowDto,
  CustomerHeaderDto,
  CustomerSalesDto,
  OrderWithoutPricesRowDto,
} from '@shakti/contracts';
import { StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDate, formatRupees } from '../../screens/format';
import { ORDER_STATE_TONE, orderHref } from '../../screens/orders';
import { QUOTE_STATE_TONE, quoteHref } from '../../screens/quotes';
import { AccountLoans } from './views';

/** A quote or an order in the one list. */
interface SalesRow {
  id: string;
  href: Route;
  number: string;
  what: string;
  stands: string;
  tone: StatusTone;
  at: string;
  /** Null for whoever sends the goods without reading what they cost. */
  total: string | null;
}

/**
 * Quotes and orders of a customer in one list, the newest first, each opening its own page
 * (docs/runs/phase7/vs-customers.md, point 13), with the loans and the projects under it. Whoever
 * reads no lead has no quote here, and does not read that there are none.
 */
export async function SalesView({
  header,
  view,
  loans,
  projects,
}: {
  header: Pick<CustomerHeaderDto, 'readsLeads'>;
  view: CustomerSalesDto;
  /** For a reader of loans; left out where there are none. */
  loans: readonly AccountLoanRowDto[] | undefined;
  projects: ReactNode;
}) {
  const t = await getTranslations('customerPage.orders');
  const quotes = await getTranslations('quotes');
  const orders = await getTranslations('orders');
  const priced = view.ordersWithoutPrices === null;
  const orderRow = (
    o: CustomerSalesDto['orders'][number] | OrderWithoutPricesRowDto,
    total: string | null,
  ): SalesRow => ({
    id: o.id,
    href: orderHref(o.entityId, o.id),
    number: o.soNo,
    what: t('order'),
    stands: o.creditHeld ? orders('heldForCredit') : orders(`state.${o.state}`),
    tone: o.creditHeld ? 'warning' : ORDER_STATE_TONE[o.state],
    at: o.createdAt,
    total,
  });
  const rows: SalesRow[] = [
    ...view.quotes.map((q): SalesRow => ({
      id: q.id,
      href: quoteHref(q.entityId, q.id),
      number: q.quoteNo,
      what: t('quote'),
      stands:
        q.state === 'sent'
          ? t('validUntil', {
              state: quotes(`state.${q.state}`),
              date: formatDate(q.validUntil),
            })
          : quotes(`state.${q.state}`),
      tone: QUOTE_STATE_TONE[q.state],
      at: q.createdAt,
      total: q.grandTotal,
    })),
    ...(view.ordersWithoutPrices?.map((o) => orderRow(o, null)) ??
      view.orders.map((o) => orderRow(o, o.grandTotal))),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  const columns: PlainTableColumn<SalesRow>[] = [
    {
      id: 'what',
      header: t('what'),
      primary: true,
      cell: (row) => (
        <span className="flex flex-col">
          <Link
            href={row.href}
            // As high as a finger needs, also where the rows still stand as a table.
            className="font-semibold tabular-nums underline-offset-4 hover:underline max-md:-my-3 max-md:py-3"
          >
            {row.number}
          </Link>
          <span className="text-text-muted text-body-dense font-normal">{row.what}</span>
        </span>
      ),
    },
    {
      id: 'stands',
      header: t('stands'),
      phonePlace: 'own',
      phoneLabel: null,
      cell: (row) => (
        <StatusBadge tone={row.tone} className="h-auto min-h-5 whitespace-normal">
          {row.stands}
        </StatusBadge>
      ),
    },
    {
      id: 'date',
      header: t('date'),
      align: 'end',
      numeric: true,
      phonePlace: 'line',
      cell: (row) => <time dateTime={row.at}>{formatDate(row.at)}</time>,
    },
    ...(priced
      ? [
          {
            id: 'total',
            header: t('total'),
            align: 'end' as const,
            numeric: true,
            phonePlace: 'end' as const,
            phoneLabel: null,
            cell: (row: SalesRow) => (row.total === null ? '' : formatRupees(row.total)),
          },
        ]
      : []),
  ];
  const named = header.readsLeads;
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {rows.length === 0 ? (
        <p className="text-text-muted">{t(named ? 'empty' : 'emptyOrders')}</p>
      ) : (
        <PlainTable
          caption={t(named ? 'caption' : 'captionOrders')}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
        />
      )}
      {loans === undefined || loans.length === 0 ? null : <AccountLoans loans={loans} />}
      {projects}
    </div>
  );
}
