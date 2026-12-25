import type { LeftoverRowDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { dispatchHref, plainQty } from '../../screens/dispatch';
import { stockCardHref } from '../../screens/inventory';
import { orderHref } from '../../screens/orders';
import { returnHref } from '../../screens/returns';
import { listDay } from '../inventory/list-day';
import { LeftoverMore } from './leftover-more';

const muted = 'text-text-muted text-body-dense';
const link = 'text-accent-text hover:underline';

/**
 * The page of what a leftover came from; none for a change of stock, which has no page, nor for an
 * order whose page the person does not open.
 */
function sourceHref(row: LeftoverRowDto, opensOrders: boolean): Route | undefined {
  const { kind, id } = row.source;
  if (id === null) return undefined;
  switch (kind) {
    case 'dispatch':
      return dispatchHref(id);
    case 'return':
      return returnHref(id);
    case 'order':
      return opensOrders ? orderHref(row.entityId, id) : undefined;
    case 'count':
      return `/inventory/counts/${id}` as Route;
    case 'adjustment':
      return undefined;
  }
}

/**
 * What jobs did not use (docs/03-roadmap-appendix/phase3.md §9.1): each item with its hub and bin,
 * how much is left, the dispatches being picked that could take it, and where it came from. A
 * dispatch named here is a link: nothing is set aside for it. No value: leftovers carry none.
 */
export async function LeftoverList({
  rows,
  rightsOf,
  companies,
  now,
}: {
  rows: readonly LeftoverRowDto[];
  rightsOf: (entityId: number) => { writesOff: boolean; opensOrders: boolean };
  /** The companies' names, while the list covers several. */
  companies: Readonly<Record<number, string>> | undefined;
  now: Date;
}) {
  const t = await getTranslations('returns.leftoverList');
  const day = await listDay(now);
  const could = (row: LeftoverRowDto): ReactNode => {
    if (row.state !== 'available') {
      return (
        <span className="flex flex-col items-start gap-0.5">
          <StatusBadge tone={row.state === 'held' ? 'info' : 'neutral'}>
            {t(`states.${row.state}`)}
          </StatusBadge>
          {row.takenBy === null ? null : (
            <Link href={dispatchHref(row.takenBy.dispatchId)} className={`${link} text-body-dense`}>
              {t('dispatch', { number: String(row.takenBy.dispatchNo) })}
            </Link>
          )}
        </span>
      );
    }
    if (row.uses.length === 0) return <span className="text-text-muted">{t('noUse')}</span>;
    return (
      <span className="flex flex-col items-start gap-0.5">
        <StatusBadge tone="success">{t('usable')}</StatusBadge>
        {row.uses.map((use) => (
          <Link
            key={use.dispatchId}
            href={dispatchHref(use.dispatchId)}
            className={`${link} text-body-dense`}
          >
            {t('couldTake', { number: String(use.dispatchNo), qty: plainQty(use.qty) })}
          </Link>
        ))}
        {row.moreUses ? <span className={muted}>{t('moreUses')}</span> : null}
      </span>
    );
  };
  const from = (row: LeftoverRowDto) => {
    const { kind, no, customerName } = row.source;
    const what = no === null ? t(`sources.${kind}`) : t(`sourceNo.${kind}`, { number: no });
    return customerName === null ? what : t('sourceOf', { source: what, customer: customerName });
  };
  return (
    <PlainTable
      caption={t('caption')}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          id: 'item',
          header: t('columns.item'),
          primary: true,
          cell: (row) => (
            <span className="flex min-w-0 flex-col">
              <Link
                href={stockCardHref(row.entityId, row.itemId)}
                className="font-semibold hover:underline"
              >
                {row.itemName}
              </Link>
              <span className={muted}>
                {[
                  ...(row.serialNo === null ? [] : [row.serialNo]),
                  t('place', { hub: row.hubName, bin: row.binCode }),
                  ...(companies?.[row.entityId] === undefined ? [] : [companies[row.entityId]]),
                ].join(', ')}
              </span>
            </span>
          ),
        },
        {
          id: 'qty',
          header: t('columns.qty'),
          align: 'end',
          numeric: true,
          cell: (row) => plainQty(row.qty),
        },
        { id: 'could', header: t('columns.could'), cell: could },
        {
          id: 'from',
          header: t('columns.from'),
          cell: (row) => (
            <span className="flex flex-col">
              <span>{from(row)}</span>
              <span className={muted}>
                <time dateTime={row.createdAt}>{day(row.createdAt)}</time>
                {row.note === null ? null : `, ${row.note}`}
              </span>
            </span>
          ),
        },
      ]}
      actions={{
        label: t('columns.actions'),
        cell: (row) => (
          <LeftoverMore
            lot={{
              id: row.id,
              entityId: row.entityId,
              itemName: row.itemName,
              qty: row.qty,
              single: row.serialNo !== null,
            }}
            canWriteOff={row.state === 'available' && rightsOf(row.entityId).writesOff}
            source={sourceHref(row, rightsOf(row.entityId).opensOrders)}
          />
        ),
      }}
    />
  );
}
