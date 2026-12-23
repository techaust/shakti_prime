import type {
  HiddenHubDto,
  RunningLowRowDto,
  StockItemRowDto,
} from '@shakti/contracts';
import { StatusBadge, type StatusTone } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDate } from '../../screens/format';
import { formatQty, stockCardHref } from '../../screens/inventory';

/** The companies' names by id, given while a person looks at several. */
export type CompanyNames = Readonly<Record<number, string>> | undefined;

/** An item as a row names it: its name opens its page, its code, unit and company stand under it. */
async function itemCell(row: RunningLowRowDto | StockItemRowDto, companies: CompanyNames) {
  const t = await getTranslations('inventory.stockList');
  const company = companies?.[row.entityId];
  return (
    <span className="flex min-w-0 flex-col">
      <Link href={stockCardHref(row.entityId, row.itemId)} className="font-semibold hover:underline">
        {row.itemName}
      </Link>
      <span className="text-text-muted text-body-dense">
        {[t(`codeIn.${row.unit}`, { sku: row.sku }), ...(company === undefined ? [] : [company])].join(
          ', ',
        )}
      </span>
    </span>
  );
}

const NEED_TONE = {
  order_waiting: 'danger',
  nothing_ordered: 'danger',
  order_late: 'warning',
  order_drafted: 'warning',
  due_in: 'info',
} as const satisfies Record<RunningLowRowDto['need'], StatusTone>;

/** What an item that runs low needs, and the one fact that goes with it. */
async function needCell(row: RunningLowRowDto) {
  const t = await getTranslations('inventory.lowList');
  const { supply, waiting } = row;
  const due = () =>
    supply.nextDueOn === null
      ? t('dueNoDay', { qty: formatQty(supply.dueIn) })
      : t('dueOn', { qty: formatQty(supply.dueIn), date: formatDate(supply.nextDueOn) });
  /** What is on its way for an item an order waits for, or that nothing is. */
  const coming = () => {
    if (supply.lateOrder !== null) return lateLine(supply.lateOrder);
    if (Number(supply.dueIn) > 0) return due();
    if (supply.draftOrder !== null) return t('drafted', { number: supply.draftOrder.poNo });
    return t('nothingComes');
  };
  const lateLine = (order: { poNo: string; expectedAt: string | null }) =>
    order.expectedAt === null
      ? t('lateNoDay', { number: order.poNo })
      : t('lateSince', { number: order.poNo, date: formatDate(order.expectedAt) });
  const badge = t(`needs.${row.need}`, {
    orders: waiting.orders,
    qty: formatQty(waiting.qty),
  });
  const line = {
    order_waiting: coming,
    nothing_ordered: () => (row.hasPreferredVendor ? t('belowLevel') : t('noVendor')),
    order_late: () => (supply.lateOrder === null ? '' : lateLine(supply.lateOrder)),
    order_drafted: () =>
      supply.draftOrder === null ? '' : t('drafted', { number: supply.draftOrder.poNo }),
    due_in: due,
  }[row.need]();
  return (
    <span className="flex flex-col items-start gap-0.5">
      <StatusBadge tone={NEED_TONE[row.need]}>{badge}</StatusBadge>
      <span className="text-text-muted text-body-dense">{line}</span>
      {row.hiddenByCount ? (
        <span className="text-text-muted text-body-dense">{t('partCounted')}</span>
      ) : null}
    </span>
  );
}

/** Cells that read their words first: a table takes a row's cell without waiting for it. */
async function drawn<T, C>(rows: readonly T[], keyOf: (row: T) => string, draw: (row: T) => Promise<C>) {
  const cells = await Promise.all(rows.map(async (row) => [keyOf(row), await draw(row)] as const));
  const byKey = new Map(cells);
  return (row: T) => byKey.get(keyOf(row));
}

const keyOf = (row: { entityId: number; itemId: string }) => `${String(row.entityId)}/${row.itemId}`;

/** What runs low, the most pressing first (`listRunningLow`), with what each item needs. */
export async function RunningLowList({
  rows,
  companies,
}: {
  rows: readonly RunningLowRowDto[];
  companies: CompanyNames;
}) {
  const t = await getTranslations('inventory.lowList');
  const [item, need] = await Promise.all([
    drawn(rows, keyOf, (row) => itemCell(row, companies)),
    drawn(rows, keyOf, needCell),
  ]);
  const none = <span className="text-text-muted">{t('none')}</span>;
  return (
    <PlainTable
      caption={t('caption')}
      rows={rows}
      rowKey={keyOf}
      columns={[
        { id: 'item', header: t('columns.item'), primary: true, cell: item },
        { id: 'need', header: t('columns.need'), cell: need },
        {
          id: 'free',
          header: t('columns.free'),
          align: 'end',
          numeric: true,
          cell: (row) => formatQty(row.free),
        },
        {
          id: 'held',
          header: t('columns.held'),
          align: 'end',
          numeric: true,
          cell: (row) => formatQty(row.held),
        },
        {
          id: 'due',
          header: t('columns.due'),
          align: 'end',
          numeric: true,
          cell: (row) => (Number(row.supply.dueIn) === 0 ? none : formatQty(row.supply.dueIn)),
        },
      ]}
    />
  );
}

/** Every item a company holds, once, with where it stands (`listStockItems`). */
export async function StockItemsList({
  rows,
  companies,
}: {
  rows: readonly StockItemRowDto[];
  companies: CompanyNames;
}) {
  const t = await getTranslations('inventory.stockList');
  const item = await drawn(rows, keyOf, (row) => itemCell(row, companies));
  return (
    <PlainTable
      caption={t('caption')}
      rows={rows}
      rowKey={keyOf}
      columns={[
        { id: 'item', header: t('columns.item'), primary: true, cell: item },
        {
          id: 'where',
          header: t('columns.where'),
          cell: (row) => (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                {row.places
                  .map((place) => t('place', { hub: place.hubName, qty: formatQty(place.onHand) }))
                  .join(', ')}
              </span>
              {row.runningLow ? (
                <StatusBadge tone="warning">{t('runningLow')}</StatusBadge>
              ) : null}
            </span>
          ),
        },
        {
          id: 'onHand',
          header: t('columns.onHand'),
          align: 'end',
          numeric: true,
          cell: (row) => formatQty(row.onHand),
        },
        {
          id: 'held',
          header: t('columns.held'),
          align: 'end',
          numeric: true,
          cell: (row) => formatQty(row.held),
        },
        {
          id: 'free',
          header: t('columns.free'),
          align: 'end',
          numeric: true,
          cell: (row) => formatQty(row.free),
        },
      ]}
    />
  );
}

/** Says which hubs' stock a live count hides from this person; nothing for anyone else. */
export async function HiddenHubs({
  hubs,
  companies,
}: {
  hubs: readonly HiddenHubDto[];
  companies: CompanyNames;
}) {
  if (hubs.length === 0) return null;
  const t = await getTranslations('inventory.stockList');
  const names = hubs.map((hub) => {
    const company = companies?.[hub.entityId];
    return company === undefined
      ? hub.hubName
      : t('hubOf', { hub: hub.hubName, company });
  });
  return (
    <NoticeBand
      tone="plain"
      title={t('counted', { count: names.length, hubs: names.join(', ') })}
      detail={t('countedNote')}
    />
  );
}
