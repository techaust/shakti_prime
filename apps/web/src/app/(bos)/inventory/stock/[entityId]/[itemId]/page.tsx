import { hasGrant, type StockBalanceRowDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getStockCard, listStockBalances } from '../../../../../../actions/inventory';
import { listReorderRules } from '../../../../../../actions/purchase-orders';
import {
  listHubNames,
  listItemVendorRates,
  listItemVendors,
  listRunningLow,
  readItemOrders,
  readItemValue,
} from '../../../../../../actions/stock-work';
import { ItemMovements } from '../../../../../../components/inventory/item-movements';
import {
  ItemBand,
  ItemFigures,
  ItemHolds,
  ItemLevels,
  ItemPlaces,
  ItemValue,
  ItemVendors,
  ItemWaiters,
  LastMovements,
  type ItemDoors,
} from '../../../../../../components/inventory/item-parts';
import {
  AdjustButton,
  ItemMore,
  ItemTasks,
  type ItemRights,
} from '../../../../../../components/inventory/item-tasks';
import { ReadFailed } from '../../../../../../components/screens/read-failed';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../../screens/access';
import { readGrown } from '../../../../../../screens/grown-list';
import { stockCardHref, stockListHref } from '../../../../../../screens/inventory';
import { visibleNav } from '../../../../../../screens/menu-access';
import { firstFailure } from '../../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** How many of the last movements stand on the page itself. */
const LAST_MOVEMENTS = 3;
/** An item stands in fewer bins of one company than this many steps read. */
const BIN_STEPS = 10;

interface Params {
  entityId: string;
  itemId: string;
}

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-stock'),
    (await getTranslations('inventory.itemPage'))('screen'),
  );
}

/**
 * An item in one company (docs/03-roadmap-appendix/phase3.md §6.2): whether there is some, who
 * waits for it and whom it is held for, when more comes, and who supplies it; beside them what each
 * hub holds, the reorder levels and the last movements. `?movements=all` lists every movement.
 * Vendors' rates and the value at cost are read only for a person with the right to each. An
 * address that names no company or item of the caller's shows the not-found screen. `?list=` is the
 * Stock list the item was opened from, for the way back.
 */
export default async function ItemPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-stock'));
  const { entityId: rawEntityId, itemId } = await params;
  const query = await searchParams;
  const entityId = Number(rawEntityId);
  if (
    !Number.isInteger(entityId) ||
    !principal.entityIds.includes(entityId) ||
    !UUID.test(itemId)
  ) {
    notFound();
  }
  const { permissions } = principal;
  const can = (key: Parameters<typeof hasGrant>[1]) => hasGrant(permissions, key, 'entity');
  const all = query.movements === 'all';
  const cursor = typeof query.from === 'string' ? query.from : undefined;
  const item = { entityId, itemId };

  const [t, card, hubs, stock, rules, orders, low, vendors, rates, value] = await Promise.all([
    getTranslations('inventory.itemPage'),
    getStockCard({
      ...item,
      limit: all ? 50 : LAST_MOVEMENTS,
      ...(all && cursor !== undefined ? { cursor } : {}),
    }),
    listHubNames(),
    readGrown<StockBalanceRowDto, StockBalances>(BIN_STEPS, (page) =>
      listStockBalances({ ...item, ...page }),
    ),
    listReorderRules(item),
    readItemOrders(item),
    listRunningLow({ ...item, limit: 1 }),
    all ? undefined : listItemVendors({ itemId }),
    !all && can('procurement.rate.read') ? listItemVendorRates(item) : undefined,
    !all && can('finance.cost.read') ? readItemValue(item) : undefined,
  ]);
  if (!card.ok && card.error === 'stock_item_missing') notFound();
  const company = companyNames(access)[entityId] ?? '';
  const from = typeof query.list === 'string' ? query.list : undefined;
  const list = stockListHref(entityId, from);
  if (!card.ok || !hubs.ok || !stock.ok || !rules.ok || !orders.ok || !low.ok) {
    return (
      <Page
        title={card.ok ? card.data.item.name : t('screen')}
        back={{ href: list, label: t('back') }}
      >
        <ReadFailed
          title={t('failed')}
          failure={
            firstFailure(card, hubs, stock, rules, orders, low) ?? { error: 'internal', attempt: 0 }
          }
        />
      </Page>
    );
  }

  const thing = card.data.item;
  // What a live count hides from this reader; the band at the top says so, once for the page.
  const hidden = card.data.hiddenByCount;
  // A count that hides none of its stock now still hides what moved in the hub before.
  const counting = low.data.hiddenHubs.length > 0;
  const open = new Set(visibleNav(permissions).map((screen) => screen.id));
  const doors: ItemDoors = {
    orders: open.has('procurement'),
    order: can('procurement.po.write') && thing.isActive,
    vendors: open.has('procurement'),
  };
  const rights: ItemRights = {
    adjust: can('inventory.stock.adjust'),
    move: can('inventory.stock.move') && thing.isActive,
    levels: can('procurement.po.write'),
    extend: can('inventory.stock.adjust') ? 'stock' : can('sales.order.cancel') ? 'order' : null,
  };
  const hubNames = new Map(hubs.data.hubs.map((hub) => [hub.code, hub.name]));
  const lowRow = low.data.items[0];
  const optional = firstFailure(
    ...[vendors, rates, value].flatMap((answer) => (answer === undefined ? [] : [answer])),
  );

  return (
    <ItemTasks
      entityId={entityId}
      item={thing}
      hubs={hubs.data.hubs}
      stock={stock.data.items}
      rules={rules.data}
      extendAuthority={rights.extend}
    >
      <Page
        title={all ? t('movementsOf', { name: thing.name }) : thing.name}
        description={t(thing.isSerialTracked ? 'aboutSerials' : 'about', {
          sku: thing.sku,
          company,
        })}
        back={
          all
            ? { href: stockCardHref(entityId, itemId, from), label: thing.name }
            : { href: list, label: t('back') }
        }
        {...(all
          ? {}
          : {
              badge: thing.isActive ? (
                lowRow === undefined ? undefined : (
                  <StatusBadge tone={lowRow.need === 'due_in' ? 'info' : 'danger'}>
                    {t('runningLow')}
                  </StatusBadge>
                )
              ) : (
                <StatusBadge tone="neutral">{t('notInUse')}</StatusBadge>
              ),
              ...(rights.adjust && thing.isActive
                ? { secondary: <AdjustButton label={t('adjust')} /> }
                : {}),
              ...(rights.move || rights.levels
                ? {
                    more: (
                      <ItemMore
                        label={t('more', { name: thing.name })}
                        rights={rights}
                        rules={rules.data}
                        links={
                          can('procurement.rate.read')
                            ? [
                                {
                                  id: 'compare',
                                  label: t('compare'),
                                  href: '/procurement/compare',
                                },
                              ]
                            : []
                        }
                      />
                    ),
                  }
                : {}),
            })}
      >
        {all ? (
          <ItemMovements
            entityId={entityId}
            itemId={itemId}
            card={card.data}
            hubs={hubNames}
            canReverse={rights.adjust}
            later={cursor !== undefined}
            counting={counting}
            list={from}
          />
        ) : (
          <>
            {hidden ? (
              <NoticeBand tone="plain" title={t('counted')} detail={t('countedNote')} />
            ) : null}
            <ItemBand low={lowRow} orders={orders.data} entityId={entityId} doors={doors} />
            <div className="grid min-w-0 gap-x-9 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
              <div className="flex min-w-0 flex-col gap-8">
                <ItemFigures stock={stock.data.items} orders={orders.data} hidden={hidden} />
                <ItemWaiters orders={orders.data} />
                <ItemHolds orders={orders.data} rights={rights} now={new Date()} hidden={hidden} />
                {vendors?.ok === true ? (
                  <ItemVendors
                    entityId={entityId}
                    suppliers={vendors.data}
                    rates={rates?.ok === true ? rates.data : undefined}
                    doors={doors}
                  />
                ) : null}
                {optional === undefined ? null : (
                  <ReadFailed title={t('partFailed')} failure={optional} />
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-8">
                <ItemPlaces stock={stock.data.items} hidden={hidden} />
                {value?.ok === true ? <ItemValue value={value.data} /> : null}
                <ItemLevels item={thing} rules={rules.data} orders={orders.data} doors={doors} />
                <LastMovements
                  entityId={entityId}
                  itemId={itemId}
                  movements={card.data.movements}
                  hubs={hubNames}
                  hidden={hidden}
                  counting={counting}
                  list={from}
                />
              </div>
            </div>
          </>
        )}
      </Page>
    </ItemTasks>
  );
}

interface StockBalances {
  items: StockBalanceRowDto[];
  nextCursor: string | null;
  hiddenByCount: boolean;
}
