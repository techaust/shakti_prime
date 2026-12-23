'use client';

import type {
  OrderWithoutPricesPageDto,
  OrderWithoutPricesRowDto,
  SalesOrderPageDto,
  SalesOrderRowDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  Field,
  Input,
  Select,
  StatusBadge,
  type DataGridColumn,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState, type SyntheticEvent } from 'react';
import { listOrders, listOrdersWithoutPrices } from '../../actions/orders';
import { SEARCH_MIN_CHARS } from '../../screens/contract-values';
import { formatDate, formatRupees } from '../../screens/format';
import {
  ORDER_FILTERS,
  orderFilter,
  orderFilterInput,
  type OrderFilter,
} from '../../screens/order-filter';
import { ORDER_STATE_TONE, orderHref } from '../../screens/orders';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useQuery } from '../screens/use-command';

const PAGE_SIZE = 50;

/** A row as the list was read: in full, or without its total and what it was made from. */
type Row = OrderWithoutPricesRowDto & Partial<Pick<SalesOrderRowDto, 'quoteId' | 'grandTotal'>>;
type RowPage = SalesOrderPageDto | OrderWithoutPricesPageDto;

/** Whether a search took its most candidates; the list without prices has no such limit. */
const cappedOf = (page: RowPage): boolean => 'searchCapped' in page && page.searchCapped;

/**
 * `/orders` (docs/03-roadmap-appendix/phase1.md §8.3): the orders the caller reads, newest first, a page at a
 * time, with a choice of status, those held for credit first, and a search by any part of the order number (RPT-03). An order
 * held for credit says so. Whoever sends the goods without reading the orders in full has no Total
 * and no Made from.
 */
export function OrdersScreen({
  initial,
  initialShow,
  withoutPrices = false,
  pickCompany = false,
  companies,
  showCompany,
}: {
  initial: RowPage;
  /** What the first page was read for (`/orders?show=`), all orders when none. */
  initialShow: OrderFilter | undefined;
  /** The rows are the dispatcher's, without their prices (`seesOrdersWithoutPrices()`). */
  withoutPrices?: boolean;
  /** The companies viewed together list no order for the reader: an empty list says to pick one. */
  pickCompany?: boolean;
  companies: Record<number, string>;
  showCompany: boolean;
}) {
  const t = useTranslations('orders');
  const common = useTranslations('common');
  const [rows, setRows] = useState<Row[]>(initial.items);
  const [nextCursor, setNextCursor] = useState(initial.nextCursor);
  const [show, setShow] = useState(initialShow);
  const [query, setQuery] = useState<string | undefined>();
  // Whether the last search took its most candidates, so older matches may be left out.
  const [capped, setCapped] = useState(cappedOf(initial));
  // A search of fewer letters than a search needs is refused with the reason (not run unseen).
  const [tooShort, setTooShort] = useState(false);
  const { load, pending, failure } = useQuery<RowPage>();
  // The status and number the rows on screen were read for; an older answer is dropped.
  const readFor = useRef<{ show: OrderFilter | undefined; q: string | undefined }>({
    show: initialShow,
    q: undefined,
  });

  function read(
    next: { show: OrderFilter | undefined; q: string | undefined },
    cursor: string | null,
  ) {
    readFor.current = next;
    load(
      () =>
        (withoutPrices ? listOrdersWithoutPrices : listOrders)({
          limit: PAGE_SIZE,
          ...(cursor === null ? {} : { cursor }),
          ...orderFilterInput(next.show),
          ...(next.q === undefined ? {} : { q: next.q }),
        }),
      (page) => {
        if (readFor.current !== next) return;
        setRows((all) => (cursor === null ? page.items : [...all, ...page.items]));
        setNextCursor(page.nextCursor);
        setCapped(cappedOf(page));
      },
    );
  }

  function readFirst(next: { show: OrderFilter | undefined; q: string | undefined }) {
    setRows([]);
    setNextCursor(null);
    setCapped(false);
    read(next, null);
  }

  function search(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = formText(new FormData(e.currentTarget), 'q').trim();
    if (text.length > 0 && text.length < SEARCH_MIN_CHARS) {
      setTooShort(true);
      return;
    }
    setTooShort(false);
    const q = text === '' ? undefined : text;
    setQuery(q);
    readFirst({ show, q });
  }

  const columns: DataGridColumn<Row>[] = [
    {
      id: 'number',
      header: t('columns.number'),
      primary: true,
      cell: (r) => (
        <Link
          href={orderHref(r.entityId, r.id)}
          className="text-accent-text tabular-nums hover:underline"
        >
          {r.soNo}
        </Link>
      ),
    },
    { id: 'customer', header: t('columns.customer'), cell: (r) => r.customerName },
    {
      id: 'state',
      header: t('columns.state'),
      cell: (r) =>
        r.creditHeld ? (
          <StatusBadge tone="warning">{t('heldForCredit')}</StatusBadge>
        ) : (
          <StatusBadge tone={ORDER_STATE_TONE[r.state]}>{t(`state.${r.state}`)}</StatusBadge>
        ),
    },
    ...(withoutPrices
      ? []
      : ([
          {
            id: 'source',
            header: t('columns.source'),
            cell: (r) => (r.quoteId === null ? t('fromDealer') : t('fromQuote')),
          },
          {
            id: 'total',
            header: t('columns.total'),
            numeric: true,
            cell: (r) => (r.grandTotal === undefined ? '' : formatRupees(r.grandTotal)),
          },
        ] satisfies DataGridColumn<Row>[])),
    {
      id: 'created',
      header: t('columns.created'),
      cell: (r) => <time dateTime={r.createdAt}>{formatDate(r.createdAt)}</time>,
    },
  ];
  if (showCompany) {
    columns.push({
      id: 'company',
      header: t('columns.company'),
      cell: (r) => companies[r.entityId] ?? '',
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <form
        onSubmit={search}
        className="flex"
        role="search"
        aria-label={t('searchLabel')}
        noValidate
      >
        <Field
          id="orders-search"
          label={t('searchLabel')}
          helper={t('searchHelper')}
          error={tooShort ? t('searchTooShort') : undefined}
          className="min-w-0 flex-1 sm:max-w-xl"
          actions={
            <>
              <Button type="submit" pending={pending && rows.length === 0}>
                {t('search')}
              </Button>
              {query === undefined ? null : (
                <Button
                  type="reset"
                  variant="secondary"
                  onClick={() => {
                    setQuery(undefined);
                    setTooShort(false);
                    readFirst({ show, q: undefined });
                  }}
                >
                  {t('clearSearch')}
                </Button>
              )}
            </>
          }
        >
          <Input name="q" type="search" maxLength={80} autoComplete="off" />
        </Field>
      </form>
      <div className="max-w-xs">
        <Field id="orders-state" label={t('filterState')}>
          <Select
            value={show ?? ''}
            onChange={(e) => {
              const next = orderFilter(e.currentTarget.value);
              setShow(next);
              readFirst({ show: next, q: query });
            }}
          >
            <option value="">{t('allStates')}</option>
            {ORDER_FILTERS.map((f) => (
              <option key={f} value={f}>
                {f === 'held' ? t('heldForCredit') : t(`state.${f}`)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <FailureMessage failure={failure} />
      {query !== undefined && capped ? (
        <p role="status" className="text-text-muted text-sm">
          {t('searchCapped')}
        </p>
      ) : null}
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={pending && rows.length === 0}
        empty={
          failure === undefined ? (
            <EmptyState
              message={
                pickCompany
                  ? t('emptyPickCompany')
                  : query !== undefined
                    ? t('emptySearch')
                    : show === undefined
                      ? t('empty')
                      : t('emptyState')
              }
            />
          ) : null
        }
        loadMore={
          nextCursor === null
            ? undefined
            : {
                label: common('loadMore'),
                onLoadMore: () => {
                  read(readFor.current, nextCursor);
                },
                pending,
              }
        }
      />
    </div>
  );
}
