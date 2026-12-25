'use client';

import type { ExtendAuthority, ItemHoldDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import type { MoreItem } from '@shakti/ui/more-menu';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { useRef, type ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import { formatQty, istDate } from '../../screens/inventory';
import { PageMore } from '../shell/page-more';
import type { HoldChange } from './hold-change-dialog';

/** What the table reads of a hold. */
type Hold = Pick<
  ItemHoldDto,
  'id' | 'hubName' | 'binCode' | 'qty' | 'expiresAt' | 'extended' | 'endsSoon'
>;

/** Opens the form of a change, and says which button gets the focus back. */
export type AskHoldChange<R> = (
  change: HoldChange,
  hold: R,
  button: () => HTMLButtonElement | null,
) => void;

export interface HoldRights {
  /** The grant the reader extends a hold with, or null when they may not. */
  extend: ExtendAuthority | null;
  /** Moves a hold to another hub, or lets it go. */
  adjust: boolean;
}

/** A hold with what stands in its first column, and what its buttons call it. */
export interface HeldRow<R extends Hold> {
  hold: R;
  first: ReactNode;
  who: string;
}

const daysTo = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * The stock held for orders, soonest to end first, on the item's page and on the order's: the first
 * column says for whom, or what.
 */
export function HoldsTable<R extends Hold>({
  rows,
  header,
  place = true,
  today,
  rights,
  onAsk,
}: {
  rows: readonly HeldRow<R>[];
  /** Of the first column. */
  header: string;
  /** Whether the hub and bin have a column of their own, or stand in the first one. */
  place?: boolean;
  /** The day in India, as `YYYY-MM-DD`. */
  today: string;
  rights: HoldRights;
  onAsk: AskHoldChange<R>;
}) {
  const t = useTranslations('holds.reservations');
  const may = rights.adjust || (rights.extend !== null && rows.some((r) => !r.hold.extended));
  return (
    <PlainTable
      caption={t('heading')}
      rows={rows}
      rowKey={({ hold }) => hold.id}
      columns={[
        { id: 'first', header, primary: true, cell: (r) => r.first },
        ...(place
          ? [
              {
                id: 'where',
                header: t('columns.where'),
                cell: ({ hold }: HeldRow<R>) =>
                  t('place', { hub: hold.hubName, bin: hold.binCode }),
              },
            ]
          : []),
        {
          id: 'until',
          header: t('columns.until'),
          cell: ({ hold }) => <HeldUntil hold={hold} today={today} />,
        },
        {
          id: 'qty',
          header: t('columns.quantity'),
          align: 'end',
          numeric: true,
          cell: ({ hold }) => formatQty(hold.qty),
        },
      ]}
      {...(may
        ? {
            actions: {
              label: t('columns.actions'),
              cell: (row: HeldRow<R>) => <HoldActions {...row} rights={rights} onAsk={onAsk} />,
            },
          }
        : {})}
    />
  );
}

function HeldUntil({ hold, today }: { hold: Hold; today: string }) {
  const t = useTranslations('holds.reservations');
  const left = daysTo(today, istDate(new Date(hold.expiresAt)));
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <time dateTime={hold.expiresAt} className="tabular-nums">
        {formatDate(hold.expiresAt)}
      </time>
      {hold.endsSoon ? (
        <StatusBadge tone="warning">{t('ends', { days: Math.max(left, 0) })}</StatusBadge>
      ) : null}
      {hold.extended ? <StatusBadge tone="neutral">{t('extended')}</StatusBadge> : null}
    </span>
  );
}

/**
 * What a person may do with one hold: Extend stands on the row once the hold is about to end, and
 * is otherwise in the row's menu, with moving it to another hub and letting it go.
 */
function HoldActions<R extends Hold>({
  hold,
  who,
  rights,
  onAsk,
}: {
  hold: R;
  who: string;
  rights: HoldRights;
  onAsk: AskHoldChange<R>;
}) {
  const t = useTranslations('holds.reservations');
  const extend = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const extendable = rights.extend !== null && !hold.extended;
  const now = extendable && hold.endsSoon;
  const fromMenu = (change: HoldChange) => {
    onAsk(change, hold, () => menu.current);
  };
  const items: MoreItem[] = [
    ...(extendable && !now
      ? [
          {
            id: 'extend',
            label: t('extendHold'),
            onSelect: () => {
              fromMenu('extend');
            },
          },
        ]
      : []),
    ...(rights.adjust
      ? [
          {
            id: 'move',
            label: t('moveHold'),
            onSelect: () => {
              fromMenu('move');
            },
          },
          {
            id: 'release',
            label: t('releaseHold'),
            serious: true,
            onSelect: () => {
              fromMenu('release');
            },
          },
        ]
      : []),
  ];
  return (
    <span className="inline-flex items-center gap-2">
      {now ? (
        <Button
          ref={extend}
          size="sm"
          variant="secondary"
          aria-label={t('extendFor', { who })}
          onClick={() => {
            onAsk('extend', hold, () => extend.current);
          }}
        >
          {t('extend')}
        </Button>
      ) : null}
      <PageMore label={t('holdMore', { who })} items={items} buttonRef={menu} />
    </span>
  );
}
