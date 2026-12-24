import { hasGrant } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { OrdersIcon } from '@shakti/ui/icons';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  findDispatches,
  listDispatchWork,
  listHubNames,
  readDispatchTabs,
} from '../../../../actions/stock-work';
import { DispatchWorkList } from '../../../../components/dispatch/dispatch-work-list';
import { tabCount } from '../../../../screens/tab-count';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters, type ListFilter } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import {
  DELIVERED_SINCE,
  deliveredFrom,
  dispatchAsk,
  DISPATCH_TABS,
  formerSection,
  type DeliveredSince,
  type DispatchTab,
} from '../../../../screens/dispatch';
import { readGrown, stepsParam, withQuery } from '../../../../screens/grown-list';
import { visibleNav } from '../../../../screens/menu-access';
import { firstFailure } from '../../../../screens/result';
import { dispatchCompanies } from './companies';
import { grantsIn } from './read';

export const dynamic = 'force-dynamic';

const PATH = '/inventory/dispatch';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-dispatch'),
    (await getTranslations('dispatch'))('title'),
  );
}

const one = (value: string | string[] | undefined) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;

const isSince = (value: string | undefined): value is DeliveredSince =>
  value !== undefined && Object.hasOwn(DELIVERED_SINCE, value);

/**
 * Dispatch (docs/03-roadmap-appendix/phase3.md §8.1): what is to be picked or to leave, oldest
 * first; what is on the road, a bill that runs out on top; and what was delivered, on any day. The
 * list covers the companies of the top bar the person reads dispatches in, or the one `?company=`
 * names. `q` finds any dispatch by its number, its order or its customer, whatever its tab. A
 * dispatch is made from its order.
 */
export default async function DispatchesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-dispatch'));
  const query = await searchParams;
  const companies = dispatchCompanies(principal, access.entities);
  const ids = Object.keys(companies).map(Number);
  const asked = companyParam(query.company);
  if (ids.length === 0 || (asked !== undefined && !(asked in companies))) notFound();
  const entityId = asked ?? (ids.length === 1 ? ids[0] : undefined);
  const scope = entityId === undefined ? {} : { entityId };

  // The filters read the address, so an address of before becomes today's first.
  const former = formerSection(query.view);
  if (former !== undefined) {
    redirect(withQuery(PATH, { company: one(query.company), q: one(query.q), ...former }));
  }
  const { view, kind } = dispatchAsk(query.view, query.kind);
  const q = one(query.q)?.slice(0, 80);
  const hub = one(query.hub);
  const hubId = hub !== undefined && UUID.test(hub) ? hub : undefined;
  const chosen = one(query.since);
  const since = view === 'delivered' && isSince(chosen) ? chosen : undefined;
  const steps = stepsParam(query.show);
  const now = new Date();

  const [t, hubs, tabs, found, list] = await Promise.all([
    getTranslations('dispatch'),
    listHubNames(),
    readDispatchTabs(scope),
    q === undefined ? undefined : findDispatches({ ...scope, q, limit: 50 }),
    q === undefined
      ? readGrown(steps, (page) =>
          listDispatchWork({
            ...scope,
            view,
            ...(kind === undefined ? {} : kind === 'bill_ends' ? { billEnds: true } : { kind }),
            ...(hubId === undefined ? {} : { hubId }),
            ...(since === undefined ? {} : { from: deliveredFrom(since, now) }),
            ...page,
          }),
        )
      : undefined,
  ]);
  const answer = found ?? list;
  const rows = answer?.ok === true ? answer.data.items : [];
  const failure = answer === undefined ? undefined : firstFailure(answer);
  const kept = {
    company: asked === undefined ? undefined : String(asked),
    view,
    kind,
    hub: hubId,
    since,
  };
  const orders = visibleNav(principal.permissions).some((screen) => screen.id === 'orders');
  const counts: Record<DispatchTab, number | null> = tabs.ok
    ? {
        to_do: tabs.data.toDo,
        on_the_road: tabs.data.onTheRoad,
        delivered: tabs.data.delivered,
      }
    : { to_do: null, on_the_road: null, delivered: null };
  const sends = hasGrant(principal.permissions, 'inventory.dispatch.write', 'entity');

  return (
    <Page
      title={t('title')}
      description={t('about')}
      {...(orders
        ? {
            secondary: (
              <Button asChild variant="secondary">
                <Link href={withQuery('/orders', { company: kept.company })}>
                  <OrdersIcon aria-hidden />
                  {t('openOrders')}
                </Link>
              </Button>
            ),
          }
        : {})}
      tabs={
        <PageTabs label={t('sections')}>
          {DISPATCH_TABS.map((tab) => {
            const count = tabCount(counts[tab]);
            return (
              <PageTab
                key={tab}
                asChild
                current={q === undefined && tab === view}
                {...(count === undefined ? {} : { count })}
                {...(tab === 'to_do' && sends && (counts.to_do ?? 0) > 0
                  ? { urgentText: t('toDoUrgent') }
                  : {})}
              >
                <Link href={withQuery(PATH, { company: kept.company, view: tab }) as Route}>
                  {t(`work.tabs.${tab}`)}
                </Link>
              </PageTab>
            );
          })}
        </PageTabs>
      }
    >
      <ListFilters
        label={t('filters.label')}
        search={{ param: 'q', label: t('filters.search'), least: 1 }}
        filters={
          q === undefined
            ? await filterRow({
                view,
                companies: ids.length > 1 ? companies : {},
                hubs: hubs.ok ? hubs.data.hubs : [],
              })
            : []
        }
      />
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {rows.length > 0 ? (
        <DispatchWorkList
          rows={rows}
          {...(q === undefined ? { tab: view } : {})}
          rightsOf={(id) => {
            const grants = grantsIn(principal, access, id);
            return {
              sends: hasGrant(grants, 'inventory.dispatch.write', 'entity'),
              bills: hasGrant(grants, 'inventory.eway.write', 'entity'),
            };
          }}
          companies={ids.length > 1 && entityId === undefined ? companies : undefined}
          now={now}
        />
      ) : null}
      {answer?.ok === true && rows.length === 0 ? (
        <Nothing
          view={view}
          q={q}
          filtered={kind !== undefined || hubId !== undefined || since !== undefined}
          company={kept.company}
        />
      ) : null}
      {found?.ok === true && found.data.more ? (
        <NoticeBand tone="plain" title={t('foundMore', { count: rows.length })} />
      ) : null}
      {list?.ok === true ? (
        <GrowList
          shown={rows.length}
          steps={steps}
          more={list.data.nextCursor !== null}
          href={withQuery(PATH, { ...kept, show: String(steps + 1) })}
        />
      ) : null}
    </Page>
  );
}

/** The filters: the company for a person of several, the hub, and the tab's own. */
async function filterRow({
  view,
  companies,
  hubs,
}: {
  view: DispatchTab;
  companies: Readonly<Record<number, string>>;
  hubs: readonly { id: string; name: string; kind: string }[];
}): Promise<ListFilter[]> {
  const t = await getTranslations('dispatch.filters');
  const names = Object.entries(companies);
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
    {
      param: 'hub',
      label: t('hub'),
      all: t('anyHub'),
      options: hubs
        .filter((hub) => hub.kind !== 'transit')
        .map((hub) => ({ value: hub.id, label: hub.name })),
    },
    ...(view === 'to_do'
      ? [
          {
            param: 'kind',
            label: t('kind'),
            all: t('anyKind'),
            options: [
              { value: 'to_pick', label: t('toPick') },
              { value: 'ready', label: t('ready') },
            ],
          },
        ]
      : []),
    ...(view === 'on_the_road'
      ? [
          {
            param: 'kind',
            label: t('bills'),
            all: t('anyBill'),
            options: [{ value: 'bill_ends', label: t('billEnds') }],
          },
        ]
      : []),
    ...(view === 'delivered'
      ? [
          {
            param: 'since',
            label: t('since'),
            all: t('anyDay'),
            options: [
              { value: 'today', label: t('today') },
              { value: 'week', label: t('week') },
              { value: 'month', label: t('month') },
            ],
          },
        ]
      : []),
  ];
}

/** An empty list says why it is, and what comes next. */
async function Nothing({
  view,
  q,
  filtered,
  company,
}: {
  view: DispatchTab;
  q: string | undefined;
  filtered: boolean;
  company: string | undefined;
}) {
  const t = await getTranslations('dispatch.empty');
  if (q === undefined && !filtered) {
    return <EmptyState title={t(`${view}.title`)} message={t(`${view}.note`)} />;
  }
  return (
    <EmptyState
      title={q === undefined ? t('noMatch') : t('notFound', { text: q })}
      message={q === undefined ? t('noMatchNote') : t('notFoundNote')}
      action={
        <Button asChild variant="secondary">
          <Link href={withQuery(PATH, { company, view })}>{t('showAll')}</Link>
        </Button>
      }
    />
  );
}
