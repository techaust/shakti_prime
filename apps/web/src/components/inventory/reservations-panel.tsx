'use client';

import type {
  BackorderListDto,
  BackorderRowDto,
  ExtendAuthority,
  HubDto,
  ReservationListDto,
  ReservationRowDto,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  StatusBadge,
  toast,
  type DataGridColumn,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { listReservations } from '../../actions/reservations';
import { formatDate, formatDateTime } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { plainQuantity } from '../../screens/quotes';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { ChangeDialog, type HoldChange, type OpenHoldChange } from './hold-change-dialog';

/**
 * The stock held for an order, or for orders of one item (H2, docs/03-roadmap-appendix/phase3.md
 * §7.1), soonest to end first, with Extend (once; the Inventory Manager or the General Manager),
 * Release and Move (the Inventory Manager) for whoever holds the grant. Shown only to a holder of
 * `inventory.stock.read`, whose read it is.
 */
export function ReservationsPanel({
  entityId,
  scope,
  initial,
  hubs,
  extendAuthority,
  canAdjust,
}: {
  entityId: number;
  scope: { orderId: string } | { itemId: string };
  initial: ReservationListDto;
  hubs: readonly HubDto[];
  /** The grant the viewer extends with, or null when they may not. */
  extendAuthority: ExtendAuthority | null;
  canAdjust: boolean;
}) {
  const t = useTranslations('holds.reservations');
  const [list, setList] = useState(initial);
  const [open, setOpen] = useState<OpenHoldChange | undefined>();
  const { load, failure } = useQuery<ReservationListDto>();
  const byOrder = 'orderId' in scope;

  function reload() {
    load(() => listReservations({ entityId, ...scope }), setList);
  }

  function ask(change: HoldChange, row: ReservationRowDto, button: HTMLButtonElement) {
    setOpen({ change, row, returnFocusTo: () => [button] });
  }

  const columns: DataGridColumn<ReservationRowDto>[] = [
    byOrder
      ? {
          id: 'item',
          header: t('columns.item'),
          primary: true,
          cell: (r) => (
            <span className="flex flex-col">
              <span className="break-words">{r.itemName}</span>
              <span className="text-text-muted text-xs">
                {r.linePosition === null
                  ? r.sku
                  : `${r.sku} · ${t('line', { position: r.linePosition })}`}
              </span>
            </span>
          ),
        }
      : {
          id: 'order',
          header: t('columns.order'),
          primary: true,
          cell: (r) =>
            r.soNo === null ? (
              <span className="text-text-muted">{t('orderHidden')}</span>
            ) : (
              <Link
                href={orderHref(r.entityId, r.orderId)}
                className="text-accent-text tabular-nums hover:underline"
              >
                {r.soNo}
              </Link>
            ),
        },
    { id: 'where', header: t('columns.where'), cell: (r) => `${r.hubName} · ${r.binCode}` },
    {
      id: 'quantity',
      header: t('columns.quantity'),
      numeric: true,
      cell: (r) => plainQuantity(r.qty),
    },
    {
      id: 'until',
      header: t('columns.until'),
      cell: (r) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          <time dateTime={r.expiresAt}>{formatDate(r.expiresAt)}</time>
          {r.extended ? <StatusBadge tone="neutral">{t('extended')}</StatusBadge> : null}
        </span>
      ),
    },
  ];
  if (extendAuthority !== null || canAdjust) {
    columns.push({
      id: 'actions',
      header: t('columns.actions'),
      cell: (r) => (
        <span className="flex flex-wrap gap-2">
          {extendAuthority !== null && !r.extended ? (
            <Button
              size="sm"
              variant="secondary"
              aria-label={t('extendLabel', { item: r.itemName })}
              onClick={(e) => {
                ask('extend', r, e.currentTarget);
              }}
            >
              {t('extend')}
            </Button>
          ) : null}
          {canAdjust ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                aria-label={t('moveLabel', { item: r.itemName })}
                onClick={(e) => {
                  ask('move', r, e.currentTarget);
                }}
              >
                {t('move')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                aria-label={t('releaseLabel', { item: r.itemName })}
                onClick={(e) => {
                  ask('release', r, e.currentTarget);
                }}
              >
                {t('release')}
              </Button>
            </>
          ) : null}
        </span>
      ),
    });
  }

  const done = (message: string) => {
    setOpen(undefined);
    toast.success(message);
    reload();
  };

  return (
    <section className="flex flex-col gap-2" aria-labelledby="reservations-heading">
      <h2 id="reservations-heading" className="text-lg font-semibold">
        {t('heading')}
      </h2>
      <p className="text-text-muted text-sm">{byOrder ? t('orderIntro') : t('itemIntro')}</p>
      <FailureMessage failure={failure} />
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={list.items}
        rowKey={(r) => r.id}
        empty={<EmptyState message={t('empty')} />}
      />
      {list.more ? <p className="text-text-muted text-sm">{t('more')}</p> : null}
      {open === undefined ? null : (
        <ChangeDialog
          open={open}
          hubs={hubs}
          extendAuthority={extendAuthority}
          onClose={() => {
            setOpen(undefined);
          }}
          onDone={done}
        />
      )}
    </section>
  );
}

/**
 * The orders waiting for an item (H2, the stock card), in the order its free stock goes to them:
 * first confirmed first, a hold that ended waiting behind those already waiting.
 */
export function BackordersPanel({ entityId, list }: { entityId: number; list: BackorderListDto }) {
  const t = useTranslations('holds.backorders');
  const holds = useTranslations('holds.reservations');
  const columns: DataGridColumn<BackorderRowDto>[] = [
    {
      id: 'order',
      header: t('columns.order'),
      primary: true,
      cell: (b) =>
        b.soNo === null ? (
          <span className="text-text-muted">{holds('orderHidden')}</span>
        ) : (
          <span className="flex flex-col">
            <Link
              href={orderHref(entityId, b.orderId)}
              className="text-accent-text tabular-nums hover:underline"
            >
              {b.soNo}
            </Link>
            {b.linePosition === null ? null : (
              <span className="text-text-muted text-xs">
                {holds('line', { position: b.linePosition })}
              </span>
            )}
          </span>
        ),
    },
    {
      id: 'waiting',
      header: t('columns.waiting'),
      numeric: true,
      cell: (b) => plainQuantity(b.backordered),
    },
    {
      id: 'needed',
      header: t('columns.needed'),
      numeric: true,
      cell: (b) => plainQuantity(b.needed),
    },
    {
      id: 'since',
      header: t('columns.since'),
      cell: (b) => <time dateTime={b.queuedAt}>{formatDateTime(b.queuedAt)}</time>,
    },
  ];
  return (
    <section className="flex flex-col gap-2" aria-labelledby="backorders-heading">
      <h2 id="backorders-heading" className="text-lg font-semibold">
        {t('heading')}
      </h2>
      <p className="text-text-muted text-sm">{t('intro')}</p>
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={list.items}
        rowKey={(b) => `${b.orderId}:${String(b.linePosition ?? 0)}:${b.queuedAt}`}
        empty={<EmptyState message={t('empty')} />}
      />
      {list.more ? <p className="text-text-muted text-sm">{t('more')}</p> : null}
    </section>
  );
}
