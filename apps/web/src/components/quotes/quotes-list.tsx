'use client';

import type { ListQuoteViewInput, QuoteViewPageDto, QuoteViewRowDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { listQuoteView } from '../../actions/quotes';
import { formatRupees } from '../../screens/format';
import { quoteNeed } from '../../screens/quote-list';
import { quoteHref } from '../../screens/quotes';
import { Day, dayValues } from '../sales-lists/day';
import { PagedRows } from '../sales-lists/paged-rows';
import { ShortRows } from '../sales-lists/short-rows';

/**
 * The quotes of one view of `/quotes`: whose each is and what for, what it needs, until when it
 * holds, who made it and its total. The name opens the quote.
 */
export function QuotesList({
  first,
  input,
  now,
  companies,
  showMaker,
}: {
  first: QuoteViewPageDto;
  /** What the first page was read for; the next ones are read for the same. */
  input: ListQuoteViewInput;
  /** When the page was drawn, so that "today" is the same on the server and here. */
  now: string;
  /** The companies by their number, while several are shown together. */
  companies: Readonly<Record<number, string>> | undefined;
  /** Someone who sees only their own quotes is not told that they made each. */
  showMaker: boolean;
}) {
  const t = useTranslations('quotes');
  const name = (r: QuoteViewRowDto) => (
    <Link
      data-opens-row
      href={quoteHref(r.entityId, r.id)}
      className="hover:text-accent-text max-md:min-h-control-phone max-md:-my-2 inline-flex items-center font-semibold underline-offset-4 hover:underline"
    >
      {r.customerName}
    </Link>
  );
  const what = (r: QuoteViewRowDto) => (
    <span className="text-text-muted text-body-dense block font-normal">
      <span className="tabular-nums">{r.quoteNo}</span>
      {r.firstItem === null
        ? null
        : `, ${t('list.what', { item: r.firstItem, more: r.moreItems })}`}
      {companies === undefined ? null : <span className="block">{companies[r.entityId]}</span>}
    </span>
  );
  const needs = (r: QuoteViewRowDto) => {
    const { tone, badge, line } = quoteNeed(r, now);
    const at = line === 'sendIt' ? r.createdAt : (r.sentAt ?? r.createdAt);
    return (
      <>
        <StatusBadge tone={tone}>
          {badge === 'state' ? t(`state.${r.state}`) : t(`list.needs.${badge}`)}
        </StatusBadge>
        <span className="text-text-muted text-body-dense block pt-0.5">
          {t.rich(`list.needs.${line}`, dayValues(at))}
        </span>
      </>
    );
  };
  const columns: PlainTableColumn<QuoteViewRowDto>[] = [
    {
      id: 'customer',
      header: t('list.columns.customer'),
      primary: true,
      cell: (r) => (
        <>
          {name(r)}
          {what(r)}
        </>
      ),
    },
    { id: 'needs', header: t('list.columns.needs'), cell: needs },
    {
      id: 'validUntil',
      header: t('list.columns.validUntil'),
      numeric: true,
      cell: (r) => <Day at={r.validUntil} />,
    },
    ...(showMaker
      ? [
          {
            id: 'maker',
            header: t('list.columns.madeBy'),
            cell: (r: QuoteViewRowDto) => r.madeByName ?? t('list.noMaker'),
          },
        ]
      : []),
    {
      id: 'total',
      header: t('list.columns.total'),
      align: 'end',
      numeric: true,
      cell: (r) => formatRupees(r.grandTotal),
    },
  ];
  return (
    <PagedRows first={first} more={(cursor) => listQuoteView({ ...input, cursor })}>
      {(rows) => (
        <ShortRows
          label={t('list.title')}
          rows={rows}
          rowKey={(r) => r.id}
          name={name}
          amount={(r) => formatRupees(r.grandTotal)}
          under={(r) => (
            <>
              {what(r)}
              {needs(r)}
              <span>
                {t.rich('list.validTo', dayValues(r.validUntil))}
                {showMaker && r.madeByName !== null
                  ? `, ${t('list.madeBy', { name: r.madeByName })}`
                  : null}
              </span>
            </>
          )}
        >
          <PlainTable
            caption={t('list.title')}
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
          />
        </ShortRows>
      )}
    </PagedRows>
  );
}
