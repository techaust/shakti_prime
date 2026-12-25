import { hasGrant, type PermissionGrant } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  listPurchaseWork,
  readPurchaseOrderWorth,
  readPurchaseTabs,
} from '../../../../actions/buying';
import { listHubs } from '../../../../actions/inventory';
import { getVendor, listVendors } from '../../../../actions/procurement';
import { MoreRows } from '../../../../components/procurement/more-rows';
import { ReadAgain } from '../../../../components/procurement/read-again';
import { PurchaseList, type PurchaseWorth } from '../../../../components/procurement/purchase-list';
import { ListFilters, type ListFilter } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import {
  addressId,
  addressValue,
  ATTENTION_KINDS,
  buyingAddress,
  countOnTab,
  PURCHASE_TABS,
  purchaseListAsk,
  purchaseListInstead,
  readSteps,
  stepsAsked,
  type PurchaseListAsk,
  type PurchaseTab,
  type PurchaseView,
} from '../../../../screens/buying-list';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';
import { orderCompanies } from '../companies';

export const dynamic = 'force-dynamic';

const PATH = '/procurement/orders';
/** As many vendors as the filter offers by name; the search finds the orders of any. */
const VENDORS_OFFERED = 200;
/** The most orders one read of totals takes. */
const TOTALS_PER_READ = 100;

interface VendorOption {
  id: string;
  name: string;
}

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('procurement'), (await getTranslations('buying.work'))('title'));
}

/**
 * The vendors the filter offers, with the one the address names when it is not among them, so that the
 * box says whose orders the list holds.
 */
async function offeredVendors(
  offered: readonly VendorOption[],
  chosen: string | undefined,
  rows: readonly { vendorId: string; vendorName: string }[],
): Promise<readonly VendorOption[]> {
  if (chosen === undefined || offered.some((vendor) => vendor.id === chosen)) return offered;
  const shown = rows.find((row) => row.vendorId === chosen)?.vendorName;
  if (shown !== undefined) return [{ id: chosen, name: shown }, ...offered];
  const vendor = await getVendor({ vendorId: chosen });
  return vendor.ok ? [{ id: chosen, name: vendor.data.vendor.name }, ...offered] : offered;
}

/** The totals of the orders shown, asked for only by a reader of supplier rates. */
async function worthOf(ids: readonly string[]): Promise<ReadonlyMap<string, PurchaseWorth>> {
  const parts = Array.from({ length: Math.ceil(ids.length / TOTALS_PER_READ) }, (_, i) =>
    ids.slice(i * TOTALS_PER_READ, (i + 1) * TOTALS_PER_READ),
  );
  const answers = await Promise.all(
    parts.map((purchaseOrderIds) => readPurchaseOrderWorth({ purchaseOrderIds })),
  );
  return new Map(
    answers.flatMap((answer) =>
      answer.ok ? answer.data.items.map((item) => [item.id, item]) : [],
    ),
  );
}

/**
 * Buying › Purchase orders (docs/03-roadmap-appendix/phase3.md §7.2): what somebody must do, what is
 * due in, and what came in. It opens on what the person's work is. The list covers the companies of
 * the top bar the person reads orders in, or the one `?company=` names. `?view=open` holds every
 * order that has not ended, whichever tab it stands under, and shows as a tab of its own. The total
 * with GST is read and shown only for a holder of `procurement.rate.read`; for anyone else nothing
 * says that it is not there.
 */
export default async function PurchaseOrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('procurement'));
  const query = await searchParams;
  const companies = orderCompanies(principal, access.entities);
  const ids = Object.keys(companies).map(Number);
  const asked = companyParam(query.company);
  if (ids.length === 0 || (asked !== undefined && !(asked in companies))) notFound();
  const company = asked === undefined ? undefined : String(asked);
  const q = addressValue(query.q)?.slice(0, 80);
  const instead = purchaseListInstead(query);
  if (instead !== undefined) redirect(buyingAddress(PATH, { company, ...instead, q }));

  const entityId = asked ?? (ids.length === 1 ? ids[0] : undefined);
  const scope = entityId === undefined ? {} : { entityId };
  const ask = purchaseListAsk(query);
  const hubId = addressId(query.hub);
  const vendorId = addressId(query.vendor);
  const steps = stepsAsked(query.show);
  const read = (what: PurchaseListAsk, page: { limit: number; cursor?: string }) =>
    listPurchaseWork({
      ...scope,
      ...what,
      ...(hubId === undefined ? {} : { hubId }),
      ...(vendorId === undefined ? {} : { vendorId }),
      ...(q === undefined ? {} : { search: q }),
      ...page,
    });

  const [t, tabs, hubs, vendors, list] = await Promise.all([
    getTranslations('buying.work'),
    readPurchaseTabs(scope),
    listHubs({}),
    listVendors({ limit: VENDORS_OFFERED }),
    readSteps(steps, (page) => read(ask, page)),
  ]);
  const rows = list.ok ? list.data.items : [];
  // Without a tab in the address the read says which one the person's work opens on.
  const tab = list.ok ? list.data.view : (ask.view ?? 'due');
  const worth =
    can('procurement.rate.read', 'entity') && rows.length > 0
      ? await worthOf(rows.map((row) => row.id))
      : undefined;
  const failure = firstFailure(list);
  const writes = can('procurement.po.write', 'entity');
  const grantsIn = (id: number): readonly PermissionGrant[] =>
    access.entities.find((e) => e.entityId === id)?.grants ?? [];
  const kept = {
    company,
    view: tab,
    only: ask.only === 'cancelled' ? undefined : ask.only,
    cancelled: ask.only === 'cancelled' ? '1' : undefined,
    hub: hubId,
    vendor: vendorId,
    q,
  };
  const tabHref = (view: PurchaseView) =>
    buyingAddress(PATH, { company, view, hub: hubId, vendor: vendorId, q }) as Route;

  return (
    <Page
      title={t('title')}
      {...(writes
        ? {
            primary: (
              <Button asChild>
                <Link href={buyingAddress(`${PATH}/new`, { company })}>
                  <AddIcon aria-hidden />
                  {t('newOrder')}
                </Link>
              </Button>
            ),
          }
        : {})}
      tabs={
        <PageTabs label={t('views')}>
          {PURCHASE_TABS.map((view) => {
            const number = tabs.ok ? tabs.data[view] : undefined;
            const count = countOnTab(number);
            return (
              <PageTab
                key={view}
                asChild
                current={view === tab}
                {...(count === undefined ? {} : { count })}
                {...(view === 'attention' && writes && (number ?? 0) > 0
                  ? { urgentText: t('urgent') }
                  : {})}
              >
                <Link href={tabHref(view)}>{t(`tabs.${view}`)}</Link>
              </PageTab>
            );
          })}
          {/* All the open orders of a vendor, from the vendor's page: no tab holds them together. */}
          {tab === 'open' ? (
            <PageTab asChild current>
              <Link href={tabHref('open')}>{t('tabs.open')}</Link>
            </PageTab>
          ) : null}
        </PageTabs>
      }
    >
      <ListFilters
        label={t('filters.label')}
        search={{ param: 'q', label: t('filters.search'), least: 1 }}
        startsOver={['show']}
        filters={await filterRow({
          tab,
          companies: ids.length > 1 ? companies : {},
          hubs: hubs.ok ? hubs.data.hubs.filter((hub) => hub.kind !== 'transit') : [],
          vendors: await offeredVendors(vendors.ok ? vendors.data.items : [], vendorId, rows),
        })}
      />
      {failure === undefined ? null : <ReadAgain title={t('failed')} failure={failure} />}
      {rows.length > 0 ? (
        <PurchaseList
          rows={rows}
          tab={tab}
          rightsOf={(id) => {
            const grants = grantsIn(id);
            return {
              writes: hasGrant(grants, 'procurement.po.write', 'entity'),
              approves:
                hasGrant(grants, 'procurement.po.approve', 'entity') &&
                hasGrant(grants, 'procurement.rate.read', 'entity'),
              receives: hasGrant(grants, 'procurement.grn.write', 'entity'),
            };
          }}
          companies={entityId === undefined ? companies : undefined}
          worth={worth}
        />
      ) : null}
      {list.ok && list.data.nextCursor !== null ? (
        <MoreRows steps={steps} href={buyingAddress(PATH, { ...kept, show: steps + 1 })} />
      ) : null}
      {list.ok && rows.length === 0 ? (
        <Nothing
          tab={tab}
          q={q}
          narrowed={ask.only !== undefined || hubId !== undefined || vendorId !== undefined}
          all={buyingAddress(PATH, { company, view: tab })}
          elsewhere={
            q === undefined
              ? []
              : (
                  await Promise.all(
                    PURCHASE_TABS.filter((view) => view !== tab).map(async (view) => {
                      const found = await read({ view }, { limit: 1 });
                      return found.ok && found.data.items.length > 0
                        ? [{ view, href: tabHref(view) }]
                        : [];
                    }),
                  )
                ).flat()
          }
        />
      ) : null}
    </Page>
  );
}

/** The filters: the company for a person of several, the hub, the vendor, and the tab's own. */
async function filterRow({
  tab,
  companies,
  hubs,
  vendors,
}: {
  tab: PurchaseView;
  companies: Readonly<Record<number, string>>;
  hubs: readonly { id: string; name: string }[];
  vendors: readonly VendorOption[];
}): Promise<ListFilter[]> {
  const t = await getTranslations('buying.work.filters');
  const names = Object.entries(companies);
  const options = (list: readonly { id: string; name: string }[]) =>
    list.map(({ id, name }) => ({ value: id, label: name }));
  return [
    ...(names.length === 0
      ? []
      : [
          {
            param: 'company',
            label: t('company'),
            all: t('anyCompany'),
            options: names.map(([value, label]) => ({ value, label })),
          },
        ]),
    { param: 'hub', label: t('hub'), all: t('anyHub'), options: options(hubs) },
    { param: 'vendor', label: t('vendor'), all: t('anyVendor'), options: options(vendors) },
    ...(tab === 'attention'
      ? [
          {
            param: 'only',
            label: t('only'),
            all: t('anyKind'),
            options: ATTENTION_KINDS.map((value) => ({ value, label: t(`kinds.${value}`) })),
          },
        ]
      : []),
    ...(tab === 'received' ? [{ param: 'cancelled', label: t('cancelled') }] : []),
  ];
}

/** An empty tab says why it is, and what comes next: another tab that has what was searched for. */
async function Nothing({
  tab,
  q,
  narrowed,
  all,
  elsewhere,
}: {
  tab: PurchaseView;
  q: string | undefined;
  narrowed: boolean;
  all: Route;
  elsewhere: readonly { view: PurchaseTab; href: Route }[];
}) {
  const t = await getTranslations('buying.work');
  if (q === undefined && !narrowed) {
    return <EmptyState title={t(`empty.${tab}.title`)} message={t(`empty.${tab}.note`)} />;
  }
  const [other] = elsewhere;
  const tabName = t(`tabs.${tab}`);
  return (
    <EmptyState
      title={q === undefined ? t('empty.noMatch') : t('empty.notFound', { text: q, tab: tabName })}
      message={
        other === undefined
          ? q === undefined
            ? t('empty.noMatchNote')
            : t('empty.notFoundNote')
          : t('empty.elsewhere', { tab: t(`tabs.${other.view}`) })
      }
      action={
        <Button asChild variant="secondary">
          <Link href={other?.href ?? all}>
            {other === undefined ? t('empty.showAll') : t('empty.openTab')}
          </Link>
        </Button>
      }
    />
  );
}
