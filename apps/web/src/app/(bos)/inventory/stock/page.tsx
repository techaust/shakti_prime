import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { Button, EmptyState } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  listHubNames,
  listReceiptsToPutAway,
  listRunningLow,
  listStockItems,
  readStockTabs,
} from '../../../../actions/stock-work';
import {
  HiddenHubs,
  RunningLowList,
  StockItemsList,
  type CompanyNames,
} from '../../../../components/inventory/stock-lists';
import { ReceiptsToPutAway } from '../../../../components/inventory/receipts-to-put-away';
import { StockTabs } from '../../../../components/inventory/stock-tabs';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters, type ListFilter } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { PageMore } from '../../../../components/shell/page-more';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { ITEM_CATEGORIES, STOCK_ITEMS_ONLY } from '../../../../screens/contract-values';
import { companyParam } from '../../../../screens/customers';
import { readGrown, stepsParam, withQuery } from '../../../../screens/grown-list';
import { firstFailure } from '../../../../screens/result';
import { oneOf } from '../../../../screens/words';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PATH = '/inventory/stock';

type View = 'low' | 'items';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-stock'),
    (await getTranslations('inventory.stockPage'))('title'),
  );
}

function one(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** What the list is filtered by, from the address: an unknown value filters nothing. */
function filtersOf(query: Record<string, string | string[] | undefined>, entityId?: number) {
  const hub = one(query.hub);
  const category = one(query.category);
  const only = one(query.only);
  const search = one(query.q)?.trim().slice(0, 80);
  return {
    ...(entityId === undefined ? {} : { entityId }),
    ...(hub !== undefined && UUID.test(hub) ? { hubId: hub } : {}),
    ...(category !== undefined && oneOf(ITEM_CATEGORIES, category) ? { category } : {}),
    ...(only !== undefined && oneOf(STOCK_ITEMS_ONLY, only) ? { only } : {}),
    ...(search === undefined || search === '' ? {} : { search }),
  };
}

/**
 * Stock (docs/03-roadmap-appendix/phase3.md §6.2): what runs low and what each item needs, or every
 * item with where it stands, over the companies in the top bar or the one `?company=` names. It
 * opens on what runs low for a person who can order, on every item for anyone else. `hub`,
 * `category` and `q` filter the list, `only` leaves of every item what the overview counts, and
 * `show` says how far it has grown.
 */
export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('inventory-stock'));
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const orders = can('procurement.po.write', 'entity');
  const view: View =
    query.view === 'low' || query.view === 'items' ? query.view : orders ? 'low' : 'items';
  const steps = stepsParam(query.show);
  const { only, ...filters } = filtersOf(query, asked);
  const onlyItems = view === 'items' ? only : undefined;
  const filtered = filters.hubId ?? filters.category ?? filters.search ?? onlyItems;
  const scope = asked === undefined ? {} : { entityId: asked };

  const names = companyNames(access);
  const several = principal.entityIds.length > 1;
  const companies: CompanyNames = several && asked === undefined ? names : undefined;

  // W8: over the items to put away, the receipts they came with, each put away with one press.
  const receiving = (
    onlyItems === 'to_put_away' && filters.hubId === undefined ? principal.entityIds : []
  ).filter((id) => asked === undefined || id === asked);
  const [t, receipts, hubs, tabs, low, items] = await Promise.all([
    getTranslations('inventory.stockPage'),
    Promise.all(receiving.map((entityId) => listReceiptsToPutAway({ entityId }))),
    listHubNames(),
    readStockTabs({ ...scope, tabs: ['running_low', 'items'] }),
    view === 'low'
      ? readGrown(steps, (page) => listRunningLow({ ...filters, ...page }))
      : Promise.resolve(undefined),
    view === 'items'
      ? readGrown(steps, (page) =>
          listStockItems({ ...filters, ...(only === undefined ? {} : { only }), ...page }),
        )
      : Promise.resolve(undefined),
  ]);
  const answer = low ?? items;
  const failure = answer === undefined ? undefined : firstFailure(answer);
  const kept = {
    view,
    company: asked === undefined ? undefined : String(asked),
    hub: filters.hubId,
    category: filters.category,
    only: onlyItems,
    q: filters.search,
  };
  // What an item's page goes back to: this list, as it was filtered and as far as it had grown.
  const list = withQuery('', { ...kept, show: steps > 1 ? String(steps) : undefined }).slice(1);

  return (
    <Page
      title={t('title')}
      {...(orders
        ? {
            primary: (
              <Button asChild>
                <Link href={withQuery('/procurement/orders/new', { company: kept.company })}>
                  <AddIcon aria-hidden />
                  {t('newOrder')}
                </Link>
              </Button>
            ),
          }
        : {})}
      more={
        <PageMore label={t('more')} items={await moreItems(view, asked ?? soleOf(principal))} />
      }
      tabs={
        <StockTabs
          current={view}
          grants={principal.permissions}
          company={asked}
          low={tabs.ok ? tabs.data.runningLow : null}
          items={tabs.ok ? tabs.data.items : null}
          lowIsYours={orders}
        />
      }
    >
      <ListFilters
        label={t('filters.label')}
        search={{ param: 'q', label: t('filters.search'), least: 1 }}
        filters={await filterRow({
          view,
          hubs: hubs.ok ? hubs.data.hubs : [],
          companies: several ? principal.entityIds.map((id) => [id, names[id]] as const) : [],
        })}
      />
      {answer?.ok === true ? (
        <HiddenHubs hubs={answer.data.hiddenHubs} companies={companies} />
      ) : null}
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {receipts.map((read, i) =>
        read.ok ? (
          <ReceiptsToPutAway
            key={receiving[i]}
            receipts={read.data.receipts}
            more={read.data.more}
            canMove={can('inventory.stock.move', 'entity')}
          />
        ) : null,
      )}
      {low?.ok === true && low.data.items.length > 0 ? (
        <RunningLowList rows={low.data.items} companies={companies} list={list} />
      ) : null}
      {items?.ok === true && items.data.items.length > 0 ? (
        <StockItemsList rows={items.data.items} companies={companies} list={list} />
      ) : null}
      {answer?.ok === true && answer.data.items.length === 0 ? (
        <Nothing view={view} filtered={filtered !== undefined} company={kept.company} />
      ) : null}
      {answer?.ok === true ? (
        <GrowList
          shown={answer.data.items.length}
          steps={steps}
          more={answer.data.nextCursor !== null}
          href={withQuery(PATH, { ...kept, show: String(steps + 1) })}
        />
      ) : null}
    </Page>
  );
}

const soleOf = (principal: { entityIds: readonly number[] }) =>
  principal.entityIds.length === 1 ? principal.entityIds[0] : undefined;

/** The page's More: the stock reports, and the report that downloads this list. */
async function moreItems(view: View, entityId: number | undefined): Promise<MoreItem[]> {
  const t = await getTranslations('inventory.stockPage');
  const download = {
    id: 'download',
    label: t('download'),
  };
  return [
    { id: 'reports', label: t('reports'), href: '/inventory/reports' },
    entityId === undefined
      ? {
          ...download,
          href: '/inventory/reports/stock-on-hand',
        }
      : {
          ...download,
          href: withQuery('/inventory/reports/stock-on-hand', {
            company: String(entityId),
            belowReorder: view === 'low' ? '1' : undefined,
          }),
        },
  ];
}

/**
 * The filters: the company of a person who looks at several, the hub, the category and, on every
 * item, what the overview counts.
 */
async function filterRow({
  view,
  hubs,
  companies,
}: {
  view: View;
  hubs: readonly { id: string; name: string; kind: string }[];
  companies: readonly (readonly [number, string | undefined])[];
}): Promise<ListFilter[]> {
  const t = await getTranslations('inventory.stockPage.filters');
  const catalogue = await getTranslations('catalogue');
  return [
    ...(companies.length === 0
      ? []
      : [
          {
            param: 'company',
            label: t('company'),
            all: t('anyCompany'),
            options: companies.map(([id, name]) => ({ value: String(id), label: name ?? '' })),
          },
        ]),
    {
      param: 'hub',
      label: t('hub'),
      all: t('anyHub'),
      options: hubs
        .filter((hub) => hub.kind !== 'transit')
        .map((hub) => ({ value: hub.id, label: hub.name })),
    },
    {
      param: 'category',
      label: t('category'),
      all: t('anyCategory'),
      options: ITEM_CATEGORIES.map((c) => ({ value: c, label: catalogue(`categories.${c}`) })),
    },
    ...(view === 'items'
      ? [
          {
            param: 'only',
            label: t('only'),
            all: t('anyStock'),
            options: STOCK_ITEMS_ONLY.map((only) => ({
              value: only,
              label: t(only, { days: WORKSHOP_DEFAULTS.stock.noMovementDays }),
            })),
          },
        ]
      : []),
  ];
}

/** An empty list says why it is, and what comes next. */
async function Nothing({
  view,
  filtered,
  company,
}: {
  view: View;
  filtered: boolean;
  company: string | undefined;
}) {
  const t = await getTranslations('inventory.stockPage.empty');
  if (filtered) {
    return (
      <EmptyState
        title={t('noMatch')}
        message={t('noMatchNote')}
        action={
          <Button asChild variant="secondary">
            <Link href={withQuery(PATH, { view, company })}>{t('showAll')}</Link>
          </Button>
        }
      />
    );
  }
  return view === 'low' ? (
    <EmptyState title={t('low')} message={t('lowNote')} />
  ) : (
    <EmptyState title={t('items')} message={t('itemsNote')} />
  );
}
