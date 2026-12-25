import type { HiddenHubDto, RunningLowRowDto, StockItemRowDto } from '@shakti/contracts';
import { StatusBadge, type StatusTone } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatQty, setApart, stockCardHref } from '../../screens/inventory';
import { ROW_NAME } from './row-name';
import { supplyWords } from './supply-words';

/** The companies' names by id, given while a person looks at several. */
export type CompanyNames = Readonly<Record<number, string>> | undefined;

/**
 * An item as a row names it: its name opens its page, high enough for a finger, and its code, unit
 * and company stand under it.
 */
async function itemCell(
  row: RunningLowRowDto | StockItemRowDto,
  companies: CompanyNames,
  list: string,
  /** What stands under that. */
  more?: ReactNode,
) {
  const t = await getTranslations('inventory.stockList');
  const company = companies?.[row.entityId];
  return (
    <span className="flex min-w-0 flex-col">
      <Link href={stockCardHref(row.entityId, row.itemId, list)} className={ROW_NAME}>
        {row.itemName}
      </Link>
      <span className="text-text-muted text-body-dense">
        {[
          t(`codeIn.${row.unit}`, { sku: row.sku }),
          ...(company === undefined ? [] : [company]),
        ].join(', ')}
      </span>
      {more}
    </span>
  );
}

/**
 * A row's figures in one line, where the table has less room than a small page and draws cards:
 * the columns they have in the table are left out there.
 */
function PhoneFigures({ children }: { children: ReactNode }) {
  return <span className="text-body-dense tabular-nums @md:hidden">{children}</span>;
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
  const words = await supplyWords();
  const badge = t(`needs.${row.need}`, {
    orders: row.waiting.orders,
    qty: formatQty(row.waiting.qty),
  });
  // "30 free, level 100" has said what is free, unless other hubs hold some too.
  const levelSaysFree = row.lowAt.length === 1 && row.lowAt[0]?.free === row.free;
  return (
    <span className="flex flex-col items-start gap-0.5">
      <StatusBadge tone={NEED_TONE[row.need]}>{badge}</StatusBadge>
      {/* The level itself, under it, says that the item is below it. */}
      {row.need === 'nothing_ordered' && row.hasPreferredVendor ? null : (
        <span className="text-text-muted text-body-dense">{words.forNeed(row)}</span>
      )}
      {row.lowAt.map((place) => (
        <span key={place.hubId} className="text-text-muted text-body-dense tabular-nums">
          {row.lowAt.length === 1
            ? t('level', { free: formatQty(place.free), level: formatQty(place.reorderLevel) })
            : t('levelAt', {
                hub: place.hubName,
                free: formatQty(place.free),
                level: formatQty(place.reorderLevel),
              })}
        </span>
      ))}
      <PhoneFigures>
        {t(levelSaysFree ? 'besideLevel' : 'onPhone', {
          free: formatQty(row.free),
          held: formatQty(row.held),
          due: formatQty(row.supply.dueIn),
        })}
      </PhoneFigures>
      {row.hiddenByCount ? (
        <span className="text-text-muted text-body-dense">{t('partCounted')}</span>
      ) : null}
    </span>
  );
}

/** Cells that read their words first: a table takes a row's cell without waiting for it. */
async function drawn<T, C>(
  rows: readonly T[],
  keyOf: (row: T) => string,
  draw: (row: T) => Promise<C>,
) {
  const cells = await Promise.all(rows.map(async (row) => [keyOf(row), await draw(row)] as const));
  const byKey = new Map(cells);
  return (row: T) => byKey.get(keyOf(row));
}

const keyOf = (row: { entityId: number; itemId: string }) =>
  `${String(row.entityId)}/${row.itemId}`;

/** What runs low, the most pressing first (`listRunningLow`), with what each item needs. */
export async function RunningLowList({
  rows,
  companies,
  list,
}: {
  rows: readonly RunningLowRowDto[];
  companies: CompanyNames;
  /** The list's address without its path, for the way back from an item. */
  list: string;
}) {
  const t = await getTranslations('inventory.lowList');
  const [item, need] = await Promise.all([
    drawn(rows, keyOf, (row) => itemCell(row, companies, list)),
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
          hideOnPhone: true,
          cell: (row) => formatQty(row.free),
        },
        {
          id: 'held',
          header: t('columns.held'),
          align: 'end',
          numeric: true,
          hideOnPhone: true,
          cell: (row) => formatQty(row.held),
        },
        {
          id: 'due',
          header: t('columns.due'),
          align: 'end',
          numeric: true,
          hideOnPhone: true,
          cell: (row) => (Number(row.supply.dueIn) === 0 ? none : formatQty(row.supply.dueIn)),
        },
      ]}
    />
  );
}

const apartOf = (row: StockItemRowDto) =>
  setApart(Number(row.onHand), Number(row.held), Number(row.free));

/** Every item a company holds, once, with where it stands (`listStockItems`). */
export async function StockItemsList({
  rows,
  companies,
  list,
}: {
  rows: readonly StockItemRowDto[];
  companies: CompanyNames;
  /** The list's address without its path, for the way back from an item. */
  list: string;
}) {
  const t = await getTranslations('inventory.stockList');
  const item = await drawn(rows, keyOf, (row) =>
    itemCell(
      row,
      companies,
      list,
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <PhoneFigures>
          {t(apartOf(row) === undefined ? 'onPhone' : 'onPhoneOther', {
            onHand: formatQty(row.onHand),
            held: formatQty(row.held),
            free: formatQty(row.free),
            other: apartOf(row) ?? '',
          })}
        </PhoneFigures>
        {/* Beside where it is in the table, unless it is nowhere. */}
        {row.runningLow ? (
          <span className={row.places.length === 0 ? undefined : '@md:hidden'}>
            <StatusBadge tone="warning">{t('runningLow')}</StatusBadge>
          </span>
        ) : null}
      </span>,
    ),
  );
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
          phonePlace: 'own',
          cell: (row) =>
            row.places.length === 0 ? null : (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>
                  {row.places.map((place, i) => (
                    <span key={place.hubId} className="block @md:inline">
                      {t('place', { hub: place.hubName, qty: formatQty(place.onHand) })}
                      {i === row.places.length - 1 ? null : (
                        <span className="hidden @md:inline">{', '}</span>
                      )}
                    </span>
                  ))}
                </span>
                {/* What the figures beside it leave over; on a phone it stands in their line. */}
                {apartOf(row) === undefined ? null : (
                  <span className="text-text-muted hidden tabular-nums @md:inline">
                    {t('setApart', { other: apartOf(row) ?? '' })}
                  </span>
                )}
                {row.runningLow ? (
                  <span className="hidden @md:inline">
                    <StatusBadge tone="warning">{t('runningLow')}</StatusBadge>
                  </span>
                ) : null}
              </span>
            ),
        },
        {
          id: 'onHand',
          header: t('columns.onHand'),
          align: 'end',
          numeric: true,
          hideOnPhone: true,
          cell: (row) => formatQty(row.onHand),
        },
        {
          id: 'held',
          header: t('columns.held'),
          align: 'end',
          numeric: true,
          hideOnPhone: true,
          cell: (row) => formatQty(row.held),
        },
        {
          id: 'free',
          header: t('columns.free'),
          align: 'end',
          numeric: true,
          hideOnPhone: true,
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
    return company === undefined ? hub.hubName : t('hubOf', { hub: hub.hubName, company });
  });
  return (
    <NoticeBand
      tone="plain"
      title={t('counted', { count: names.length, hubs: names.join(', ') })}
      detail={t('countedNote')}
    />
  );
}
