import type {
  ItemHoldDto,
  ItemOrdersDto,
  ItemSuppliersDto,
  ItemValueDto,
  ItemVendorRatesDto,
  ReorderRuleRowDto,
  RunningLowRowDto,
  StockBalanceRowDto,
  StockItemDto,
  StockMovementRowDto,
} from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Figure } from '@shakti/ui/figure';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDate, formatDateTime, formatRupees } from '../../screens/format';
import { withQuery } from '../../screens/grown-list';
import {
  formatQty,
  istDate,
  rupeesOfRate,
  serialHref,
  setApart,
  stockCardHref,
} from '../../screens/inventory';
import { orderHref } from '../../screens/orders';
import { STOCK_REASONS } from '../../screens/contract-values';
import { oneOf, wordsOf } from '../../screens/words';
import { HoldActions, ReverseButton, type ItemRights } from './item-tasks';
import { ROW_NAME } from './row-name';
import { supplyWords } from './supply-words';

const muted = 'text-text-muted text-body-dense';
const sum = (values: readonly string[]) => values.reduce((total, v) => total + Number(v), 0);
const plain = (value: number) => formatQty(value.toFixed(3));

/** What a person may open from here, by the grants of the menu. */
export interface ItemDoors {
  /** Purchase orders: the page of one. */
  orders: boolean;
  /** A new purchase order. */
  order: boolean;
  vendors: boolean;
}

/**
 * What the item waits for, at the top of its page: an order that waits for it, or nothing ordered
 * of what runs low, or an order that is late or only drafted. Nothing where all is on its way.
 */
export async function ItemBand({
  low,
  orders,
  entityId,
  doors,
}: {
  low: RunningLowRowDto | undefined;
  orders: ItemOrdersDto;
  entityId: number;
  doors: ItemDoors;
}) {
  if (low === undefined || low.need === 'due_in') return null;
  const t = await getTranslations('inventory.itemPage.band');
  const words = await supplyWords();
  const { supply } = orders;
  const order = supply.lateOrder ?? supply.nextOrder ?? supply.draftOrder;
  const first = orders.waiters[0]?.customerName ?? null;
  const places = low.lowAt.map((place) => place.hubName).join(', ');
  const title = {
    order_waiting: () =>
      t('waiting', { orders: orders.waiting.orders, qty: formatQty(orders.waiting.qty) }),
    nothing_ordered: () => t('nothingOrdered', { hubs: places }),
    order_late: () => t('late', { hubs: places }),
    order_drafted: () => t('drafted', { hubs: places }),
  }[low.need]();
  const door =
    order !== null && doors.orders
      ? { href: `/procurement/orders/${order.id}`, label: t('openOrder') }
      : order === null && doors.order
        ? {
            href: withQuery('/procurement/orders/new', { company: String(entityId) }),
            label: t('orderMore'),
          }
        : undefined;
  return (
    <WaitBand
      tone={door === undefined ? 'others' : 'you'}
      title={title}
      detail={[
        ...(low.need === 'order_waiting' && first !== null
          ? [t('first', { customer: first })]
          : []),
        t('sentence', { text: words.forNeed({ ...low, supply }) }),
      ].join(' ')}
      {...(door === undefined
        ? { who: t('who') }
        : {
            action: (
              <Button asChild variant="secondary">
                <Link href={door.href}>{door.label}</Link>
              </Button>
            ),
          })}
    />
  );
}

/**
 * Free now, due in and waiting, each with what it means; three across on a phone too, until the
 * text is too large for it. While a count hides some of the stock, what is free is not all there
 * is, and with nothing else to show it is left out: the page says that it is being counted.
 */
export async function ItemFigures({
  stock,
  orders,
  hidden,
}: {
  stock: readonly StockBalanceRowDto[];
  orders: ItemOrdersDto;
  /** A live count hides some of the item's stock from the reader. */
  hidden: boolean;
}) {
  const t = await getTranslations('inventory.itemPage.figures');
  const free = sum(stock.map((row) => row.free ?? '0'));
  const onHand = sum(stock.map((row) => row.onHand));
  const held = sum(stock.map((row) => row.reserved));
  const other = setApart(onHand, held, free);
  const { supply, waiting } = orders;
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-x-5 gap-y-6">
      {hidden && onHand === 0 ? null : (
        <Figure
          label={t('free')}
          value={plain(free)}
          comparison={{
            text: hidden
              ? t('withoutCounted')
              : onHand === 0
                ? t('noneOnHand')
                : held === onHand
                  ? t('allHeld', { onHand: plain(onHand) })
                  : other === undefined
                    ? t('onHand', { onHand: plain(onHand), held: plain(held) })
                    : t('onHandOther', { onHand: plain(onHand), held: plain(held), other }),
            sense: free === 0 && !hidden ? 'worse' : 'same',
          }}
        />
      )}
      <Figure
        label={t('due')}
        value={formatQty(supply.dueIn)}
        comparison={{
          text:
            Number(supply.dueIn) === 0
              ? t('noneDue')
              : supply.nextDueOn === null
                ? supply.lateOrder === null
                  ? t('dueNoDay')
                  : t('dueLate')
                : t('dueOn', { date: formatDate(supply.nextDueOn) }),
          sense: supply.lateOrder === null ? 'same' : 'worse',
        }}
      />
      <Figure
        label={t('waiting')}
        value={formatQty(waiting.qty)}
        comparison={{
          text: t('forOrders', { count: waiting.orders }),
          sense: waiting.orders > 0 ? 'worse' : 'same',
        }}
      />
    </dl>
  );
}

/** Whom a row is for: the customer and the order's number, or that the order is another person's. */
async function forWhom(
  entityId: number,
  row: { orderId: string; soNo: string | null; customerName: string | null },
) {
  const t = await getTranslations('inventory.itemPage');
  const { soNo, customerName } = row;
  if (soNo === null) return <span className="text-text-muted">{t('otherOrder')}</span>;
  return (
    <span className="flex flex-col">
      <Link href={orderHref(entityId, row.orderId)} className={ROW_NAME}>
        {customerName ?? soNo}
      </Link>
      {customerName === null ? null : <span className={`${muted} tabular-nums`}>{soNo}</span>}
    </span>
  );
}

const daysTo = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * The stock held for orders, soonest to end first, each with what may be done with it. While a
 * count hides some of it, none to show does not mean that none is held.
 */
export async function ItemHolds({
  orders,
  rights,
  now,
  hidden,
}: {
  orders: ItemOrdersDto;
  rights: ItemRights;
  now: Date;
  /** A live count hides some of the item's stock, and what is held of it, from the reader. */
  hidden: boolean;
}) {
  const t = await getTranslations('inventory.itemPage.holds');
  const other = await getTranslations('inventory.itemPage');
  const { holds, entityId } = orders;
  if (holds.length === 0) {
    if (hidden) return null;
    return (
      <Section title={t('title')}>
        <p className="text-text-muted">{t('none')}</p>
      </Section>
    );
  }
  const names = await Promise.all(holds.map((hold) => forWhom(entityId, hold)));
  const today = istDate(now);
  const until = (hold: ItemHoldDto) => {
    const day = istDate(new Date(hold.expiresAt));
    const left = daysTo(today, day);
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
  };
  const may = rights.adjust || (rights.extend !== null && holds.some((hold) => !hold.extended));
  return (
    <Section
      title={t('title')}
      {...(hidden ? {} : { note: plain(sum(holds.map((hold) => hold.qty))) })}
    >
      <PlainTable
        caption={t('title')}
        rows={holds}
        rowKey={(hold) => hold.id}
        columns={[
          {
            id: 'customer',
            header: t('customer'),
            primary: true,
            cell: (hold) => names[holds.indexOf(hold)],
          },
          {
            id: 'where',
            header: t('where'),
            cell: (hold) => t('place', { hub: hold.hubName, bin: hold.binCode }),
          },
          { id: 'until', header: t('until'), cell: until },
          {
            id: 'qty',
            header: t('qty'),
            align: 'end',
            numeric: true,
            cell: (hold) => formatQty(hold.qty),
          },
        ]}
        {...(may
          ? {
              actions: {
                label: t('actions'),
                cell: (hold: ItemHoldDto) => (
                  <HoldActions
                    hold={hold}
                    who={hold.customerName ?? hold.soNo ?? other('otherOrder')}
                    rights={rights}
                  />
                ),
              },
            }
          : {})}
      />
      {orders.moreHolds ? <p className={muted}>{t('more', { count: holds.length })}</p> : null}
    </Section>
  );
}

/** The orders that wait for the item, in the order free stock goes to them. */
export async function ItemWaiters({ orders }: { orders: ItemOrdersDto }) {
  const { waiters, entityId } = orders;
  if (waiters.length === 0) return null;
  const t = await getTranslations('inventory.itemPage.waiters');
  const names = await Promise.all(waiters.map((row) => forWhom(entityId, row)));
  return (
    <Section title={t('title')} note={t('note')}>
      <PlainTable
        caption={t('title')}
        rows={waiters}
        rowKey={(row) => `${row.orderId}/${row.queuedAt}/${String(waiters.indexOf(row))}`}
        columns={[
          {
            id: 'customer',
            header: t('customer'),
            primary: true,
            cell: (row) => names[waiters.indexOf(row)],
          },
          {
            id: 'since',
            header: t('since'),
            cell: (row) => (
              <time dateTime={row.queuedAt} className="tabular-nums">
                {formatDate(row.queuedAt)}
              </time>
            ),
          },
          {
            id: 'needed',
            header: t('needed'),
            align: 'end',
            numeric: true,
            cell: (row) => formatQty(row.needed),
          },
          {
            id: 'waiting',
            header: t('waiting'),
            align: 'end',
            numeric: true,
            cell: (row) => formatQty(row.backordered),
          },
        ]}
      />
      {orders.moreWaiters ? <p className={muted}>{t('more', { count: waiters.length })}</p> : null}
    </Section>
  );
}

interface Supplier {
  key: string;
  vendorId: string;
  vendorName: string;
  isPreferred: boolean;
  leadTimeDays: number | null;
  quote: ItemVendorRatesDto['rates'][number] | undefined;
}

/**
 * Who supplies the item and in how many days. A person who may see vendors' rates also gets each
 * quote in force, the lowest first and marked; the vendors without one stand after them.
 */
export async function ItemVendors({
  entityId,
  suppliers,
  rates,
  doors,
}: {
  entityId: number;
  suppliers: ItemSuppliersDto;
  /** Left out for a person without the right to vendors' rates. */
  rates: ItemVendorRatesDto | undefined;
  doors: ItemDoors;
}) {
  const t = await getTranslations('inventory.itemPage.vendors');
  const known = new Map(suppliers.vendors.map((vendor) => [vendor.vendorId, vendor]));
  const quoted = new Set((rates?.rates ?? []).map((rate) => rate.vendorId));
  const rows: Supplier[] = [
    ...(rates?.rates ?? []).map((quote) => ({
      key: quote.quoteId,
      vendorId: quote.vendorId,
      vendorName: quote.vendorName,
      isPreferred: known.get(quote.vendorId)?.isPreferred ?? false,
      leadTimeDays: quote.leadTimeDays ?? known.get(quote.vendorId)?.leadTimeDays ?? null,
      quote,
    })),
    ...suppliers.vendors
      .filter((vendor) => !quoted.has(vendor.vendorId))
      .map((vendor) => ({ ...vendor, key: vendor.vendorId, quote: undefined })),
  ];
  if (rows.length === 0) {
    return (
      <Section title={t('title')}>
        <p className="text-text-muted">{t('none')}</p>
      </Section>
    );
  }
  const none = <span className="text-text-muted">{t('notSaid')}</span>;
  return (
    <Section title={t('title')}>
      <PlainTable
        caption={t('title')}
        rows={rows}
        rowKey={(row) => row.key}
        columns={[
          {
            id: 'vendor',
            header: t('vendor'),
            primary: true,
            cell: (row) => (
              <span className="flex flex-col items-start">
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                  {doors.vendors ? (
                    <Link
                      href={`/procurement/vendors/${row.vendorId}` as Route}
                      className={ROW_NAME}
                    >
                      {row.vendorName}
                    </Link>
                  ) : (
                    <span className="font-semibold">{row.vendorName}</span>
                  )}
                  {row.quote?.isLowest === true ? (
                    <StatusBadge tone="success">{t('lowest')}</StatusBadge>
                  ) : null}
                </span>
                {row.isPreferred ? <span className={muted}>{t('preferred')}</span> : null}
              </span>
            ),
          },
          {
            id: 'days',
            header: t('delivers'),
            cell: (row) =>
              row.leadTimeDays === null ? none : t('days', { count: row.leadTimeDays }),
          },
          ...(rates === undefined
            ? []
            : [
                {
                  id: 'valid',
                  header: t('validUntil'),
                  cell: (row: Supplier) =>
                    row.quote === undefined ? (
                      <span className="text-text-muted">{t('noQuote')}</span>
                    ) : (
                      <time dateTime={row.quote.validUntil} className="tabular-nums">
                        {formatDate(row.quote.validUntil)}
                      </time>
                    ),
                },
                {
                  id: 'rate',
                  header: t('rate'),
                  align: 'end' as const,
                  numeric: true,
                  cell: (row: Supplier) =>
                    row.quote === undefined ? '' : formatRupees(rupeesOfRate(row.quote.rate)),
                },
              ]),
        ]}
        {...(doors.order
          ? {
              actions: {
                label: t('actions'),
                cell: (row: Supplier) => (
                  <Button asChild size="sm" variant="secondary">
                    <Link
                      href={withQuery('/procurement/orders/new', {
                        company: String(entityId),
                        vendor: row.vendorId,
                        item: suppliers.itemId,
                      })}
                      aria-label={t('orderFrom', { vendor: row.vendorName })}
                    >
                      {t('order')}
                    </Link>
                  </Button>
                ),
              },
            }
          : {})}
      />
    </Section>
  );
}

/** What each hub holds: how much is held for orders and how much is free, then all of it. */
export async function ItemPlaces({
  stock,
  hidden,
}: {
  stock: readonly StockBalanceRowDto[];
  /** A live count hides some of the item's stock from the reader, so these are not all. */
  hidden: boolean;
}) {
  const t = await getTranslations('inventory.itemPage.places');
  if (stock.length === 0) {
    if (hidden) return null;
    return (
      <Section title={t('title')}>
        <p className="text-text-muted">{t('none')}</p>
      </Section>
    );
  }
  const hubs = new Map<string, StockBalanceRowDto[]>();
  for (const row of stock) hubs.set(row.hubId, [...(hubs.get(row.hubId) ?? []), row]);
  return (
    <Section title={t('title')}>
      <Facts
        items={[
          ...[...hubs.values()].map((bins) => {
            const [first] = bins;
            const held = sum(bins.map((bin) => bin.reserved));
            const free = sum(bins.map((bin) => bin.free ?? '0'));
            const other = setApart(sum(bins.map((bin) => bin.onHand)), held, free);
            const hub = first?.hubName ?? '';
            return {
              id: first?.hubId ?? '',
              label:
                bins.length === 1
                  ? t('oneBin', { hub, bin: first?.binCode ?? '' })
                  : t('bins', { hub, count: bins.length }),
              numeric: true,
              value:
                other === undefined
                  ? t('heldFree', { held: plain(held), free: plain(free) })
                  : t('heldFreeOther', { held: plain(held), free: plain(free), other }),
            };
          }),
          {
            id: 'all',
            label: hidden ? t('withoutCounted') : t('onHand'),
            numeric: true,
            value: plain(sum(stock.map((row) => row.onHand))),
          },
        ]}
      />
    </Section>
  );
}

/** What the company's stock of the item is worth at cost, for whoever may see costs. */
export async function ItemValue({ value }: { value: ItemValueDto }) {
  const t = await getTranslations('inventory.itemPage.value');
  return (
    <Section title={t('title')}>
      {value.rows.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <Facts
          items={[
            ...value.rows.map((row) => ({
              id: row.hubId,
              label: row.hubName,
              numeric: true,
              value: (
                <>
                  <span className="block">{formatRupees(row.value)}</span>
                  <span className={`${muted} block font-normal`}>
                    {t('each', {
                      qty: formatQty(row.qty),
                      cost: formatRupees(rupeesOfRate(row.avgCost)),
                    })}
                  </span>
                </>
              ),
            })),
            { id: 'all', label: t('total'), numeric: true, value: formatRupees(value.total) },
          ]}
        />
      )}
    </Section>
  );
}

/** The reorder levels in words, and the draft one of them made. */
export async function ItemLevels({
  item,
  rules,
  orders,
  doors,
}: {
  item: StockItemDto;
  rules: readonly ReorderRuleRowDto[];
  orders: ItemOrdersDto;
  doors: ItemDoors;
}) {
  const t = await getTranslations('inventory.itemPage.levels');
  const quantity = await getTranslations('catalogue.quantities');
  const draft = orders.supply.draftOrder;
  return (
    <Section title={t('title')}>
      {rules.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rules.map((rule) => (
            <li key={rule.id}>
              {t('rule', {
                hub: rule.hubName,
                level: formatQty(rule.reorderLevel),
                qty: quantity(item.unit, { count: Number(rule.reorderQty) }),
              })}
            </li>
          ))}
        </ul>
      )}
      {draft === null ? null : (
        <p className={muted}>
          {t.rich('draft', {
            number: () =>
              doors.orders ? (
                <Link
                  href={`/procurement/orders/${draft.id}` as Route}
                  className="text-accent-text font-medium hover:underline"
                >
                  {draft.poNo}
                </Link>
              ) : (
                draft.poNo
              ),
          })}
        </p>
      )}
    </Section>
  );
}

/** Hubs by their code, for a movement, which names its bins by it. */
type HubNames = ReadonlyMap<string, string>;

async function movementWords(hubs: HubNames) {
  const t = await getTranslations('inventory.movements');
  const reasons = await getTranslations('inventory.reasons');
  const place = (bin: NonNullable<StockMovementRowDto['from']>) =>
    t('binIn', { bin: bin.code, hub: hubs.get(bin.hubCode) ?? bin.hubCode });
  return {
    reason: (movement: StockMovementRowDto) =>
      oneOf(STOCK_REASONS, movement.reason) ? reasons(movement.reason) : wordsOf(movement.reason),
    place: (bin: StockMovementRowDto['from']) => (bin === null ? t('none') : place(bin)),
    line: (movement: StockMovementRowDto) => {
      const { from, to } = movement;
      const qty = formatQty(movement.qty);
      if (from !== null && to !== null) {
        return t('fromTo', { qty, from: place(from), to: place(to) });
      }
      if (to !== null) return t('into', { qty, to: place(to) });
      return from === null ? qty : t('outOf', { qty, from: place(from) });
    },
  };
}

/** The last few movements, with the way to all of them. */
export async function LastMovements({
  entityId,
  itemId,
  movements,
  hubs,
  hidden,
  counting = false,
  list,
}: {
  entityId: number;
  itemId: string;
  movements: readonly StockMovementRowDto[];
  hubs: HubNames;
  /** A live count hides some of the item's stock, and the page says so at its top. */
  hidden: boolean;
  /** A live count of a hub hides what moved there, so none to show does not mean there is none. */
  counting?: boolean;
  /** The Stock list the item was opened from, for the way back. */
  list?: string | undefined;
}) {
  if (hidden && movements.length === 0) return null;
  const t = await getTranslations('inventory.itemPage.last');
  const words = await movementWords(hubs);
  return (
    <Section title={t('title')}>
      {movements.length === 0 ? (
        <p className="text-text-muted">{counting ? t('counted') : t('none')}</p>
      ) : (
        <>
          <ul className="flex flex-col">
            {movements.map((movement) => (
              <li
                key={movement.id}
                className="border-border flex items-baseline justify-between gap-4 border-b py-2.5 first:pt-0"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{words.reason(movement)}</span>
                  <span className={muted}>{words.line(movement)}</span>
                </span>
                <time dateTime={movement.movedAt} className={`${muted} shrink-0 tabular-nums`}>
                  {formatDate(movement.movedAt)}
                </time>
              </li>
            ))}
          </ul>
          <div>
            {/* Its words wrap in the narrow column, where large text would push the page wide. */}
            <Button
              asChild
              variant="secondary"
              size="sm"
              className="max-md:min-h-control-phone h-auto min-h-8 max-w-full py-1 whitespace-normal max-md:h-auto"
            >
              <Link href={withQuery(stockCardHref(entityId, itemId), { movements: 'all', list })}>
                {t('all')}
              </Link>
            </Button>
          </div>
        </>
      )}
    </Section>
  );
}

/** Every movement of an item or a serial number, newest first, each to be undone where it may be. */
export async function MovementsList({
  entityId,
  movements,
  hubs,
  canReverse,
  serials = true,
}: {
  entityId: number;
  movements: readonly StockMovementRowDto[];
  hubs: HubNames;
  canReverse: boolean;
  /** Left out on a serial number's own page. */
  serials?: boolean;
}) {
  const t = await getTranslations('inventory.movements');
  const words = await movementWords(hubs);
  const undo = canReverse && movements.some((movement) => movement.reversible);
  return (
    <PlainTable
      caption={t('caption')}
      rows={movements}
      rowKey={(movement) => movement.id}
      columns={[
        {
          id: 'reason',
          header: t('columns.reason'),
          primary: true,
          cell: (movement) => (
            <span className="flex flex-col">
              <span className="font-semibold">{words.reason(movement)}</span>
              {movement.reversedById === null ? null : (
                <span className={muted}>{t('reversed')}</span>
              )}
              {movement.note === null ? null : <span className={muted}>{movement.note}</span>}
            </span>
          ),
        },
        {
          id: 'when',
          header: t('columns.when'),
          cell: (movement) => (
            <time dateTime={movement.movedAt} className="tabular-nums">
              {formatDateTime(movement.movedAt)}
            </time>
          ),
        },
        { id: 'from', header: t('columns.from'), cell: (movement) => words.place(movement.from) },
        { id: 'to', header: t('columns.to'), cell: (movement) => words.place(movement.to) },
        ...(serials && movements.some((movement) => movement.serialNo !== null)
          ? [
              {
                id: 'serial',
                header: t('columns.serial'),
                cell: (movement: StockMovementRowDto) =>
                  movement.serialId === null || movement.serialNo === null ? (
                    t('none')
                  ) : (
                    <Link
                      href={serialHref(entityId, movement.serialId)}
                      className="text-accent-text hover:underline"
                    >
                      {movement.serialNo}
                    </Link>
                  ),
              },
            ]
          : []),
        { id: 'by', header: t('columns.by'), cell: (movement) => movement.movedBy },
        {
          id: 'qty',
          header: t('columns.qty'),
          align: 'end',
          numeric: true,
          cell: (movement) => formatQty(movement.qty),
        },
      ]}
      {...(undo
        ? {
            actions: {
              label: t('columns.actions'),
              cell: (movement: StockMovementRowDto) =>
                movement.reversible ? (
                  <ReverseButton
                    movement={movement}
                    label={t('reverse')}
                    name={t('reverseNamed', {
                      reason: words.reason(movement),
                      when: formatDateTime(movement.movedAt),
                    })}
                  />
                ) : null,
            },
          }
        : {})}
    />
  );
}
