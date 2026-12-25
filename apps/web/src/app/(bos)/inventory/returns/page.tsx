import { hasGrant } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  listLeftovers,
  listReturnWork,
  readCompanyHubs,
  readReturnTabs,
} from '../../../../actions/return-work';
import { listHubNames } from '../../../../actions/stock-work';
import { HiddenHubs } from '../../../../components/inventory/stock-lists';
import { LeftoverList } from '../../../../components/returns/leftover-list';
import { ReturnWorkList } from '../../../../components/returns/return-work-list';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters, type ListFilter } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { readGrown, searchParam, stepsParam, withQuery } from '../../../../screens/grown-list';
import { firstFailure } from '../../../../screens/result';
import {
  formerReturns,
  LEFTOVERS_LOG_PATH,
  RETURN_NEW_PATH,
  RETURN_TABS,
  RETURNS_PATH,
  returnsAsk,
  type ReturnsAsk,
  type ReturnTab,
} from '../../../../screens/returns';
import { tabCount } from '../../../../screens/tab-count';
import { grantsIn } from '../dispatch/read';
import { listedCompany, returnGrants, stockCompanies } from './companies';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('inventory-returns'), (await getTranslations('returns'))('title'));
}

/**
 * Returns and leftovers (docs/03-roadmap-appendix/phase3.md §9.1): the returns that wait for
 * something, oldest first; what jobs did not use, with the dispatch that could take it; and the
 * returns that are over. The lists cover the companies of the top bar the person reads stock in, or
 * the one `?company=` names; none carries a value.
 */
export default async function ReturnsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-returns'));
  const query = await searchParams;
  const companies = stockCompanies(principal, access.entities);
  const ids = Object.keys(companies).map(Number);
  const asked = companyParam(query.company);
  if (ids.length === 0 || (asked !== undefined && !(asked in companies))) notFound();
  const company = asked === undefined ? undefined : String(asked);
  const former = formerReturns(query.view);
  if (former !== undefined) {
    const kind = typeof query.kind === 'string' ? query.kind : undefined;
    redirect(withQuery(RETURNS_PATH, { company, kind, ...former }));
  }
  const entityId = listedCompany(asked, ids, principal.entityIds);
  const scope = entityId === undefined ? {} : { entityId };
  const ask = returnsAsk(query);
  const hubId = typeof query.hub === 'string' && UUID.test(query.hub) ? query.hub : undefined;
  const q = searchParam(query.q, 1);
  const steps = stepsParam(query.show);
  const now = new Date();
  const several = ids.length > 1 && entityId === undefined ? companies : undefined;

  const wanted = {
    ...scope,
    ...(ask.state === undefined ? {} : { state: ask.state }),
    ...(hubId === undefined ? {} : { hubId }),
    ...(q === undefined ? {} : { q }),
  };
  const [t, hubs, tabs, returns, leftovers] = await Promise.all([
    getTranslations('returns'),
    entityId === undefined ? listHubNames() : readCompanyHubs({ entityId }),
    readReturnTabs(scope),
    ask.view === 'leftovers'
      ? undefined
      : readGrown(steps, (page) =>
          listReturnWork({
            ...wanted,
            view: ask.view,
            ...(ask.kind === undefined ? {} : { kind: ask.kind }),
            ...page,
          }),
        ),
    ask.view === 'leftovers'
      ? readGrown(steps, (page) => listLeftovers({ ...wanted, ...page }))
      : undefined,
  ]);
  const list = returns ?? leftovers;
  const failure = list === undefined ? undefined : firstFailure(list);
  const shown = list?.ok === true ? list.data.items.length : 0;
  const kept = { company, view: ask.view, kind: ask.kind, state: ask.state, hub: hubId, q };
  const counts: Record<ReturnTab, number | null> = tabs.ok
    ? { to_do: tabs.data.toDo, leftovers: tabs.data.leftovers, finished: tabs.data.finished }
    : { to_do: null, leftovers: null, finished: null };
  const rightsOf = (id: number) => {
    const grants = grantsIn(principal, access, id);
    return {
      ...returnGrants(grants),
      writesOff: hasGrant(grants, 'inventory.stock.adjust', 'entity'),
      opensOrders: hasGrant(grants, 'crm.account.read', 'own'),
    };
  };
  const rights = ids.map((id) => rightsOf(id));
  const logs = rights.some((r) => r.writesOff);
  const records = logs || rights.some((r) => r.supplier);
  const works = rights.some((r) => r.customer || r.supplier);

  return (
    <Page
      title={t('title')}
      description={t('about')}
      {...(records
        ? {
            primary: (
              <Button asChild>
                <Link href={withQuery(RETURN_NEW_PATH, { company })}>
                  <AddIcon aria-hidden />
                  {t('recordReturn')}
                </Link>
              </Button>
            ),
          }
        : {})}
      {...(logs
        ? {
            secondary: (
              <Button asChild variant="secondary">
                <Link href={withQuery(LEFTOVERS_LOG_PATH, { company })}>
                  {t('surplus.logLeftovers')}
                </Link>
              </Button>
            ),
          }
        : {})}
      tabs={
        <PageTabs label={t('sections')}>
          {RETURN_TABS.map((tab) => {
            const count = tabCount(counts[tab]);
            return (
              <PageTab
                key={tab}
                asChild
                current={tab === ask.view}
                {...(count === undefined ? {} : { count })}
                {...(tab === 'to_do' && works && (counts.to_do ?? 0) > 0
                  ? { urgentText: t('toDoUrgent') }
                  : {})}
              >
                <Link href={withQuery(RETURNS_PATH, { company, view: tab }) as Route}>
                  {t(`tabs.${tab}`)}
                </Link>
              </PageTab>
            );
          })}
        </PageTabs>
      }
    >
      <ListFilters
        label={t('filters.label')}
        search={{
          param: 'q',
          label: t(ask.view === 'leftovers' ? 'filters.findLeftover' : 'filters.findReturn'),
          hint: t(ask.view === 'leftovers' ? 'filters.hintLeftover' : 'filters.hintReturn'),
          least: 1,
        }}
        filters={await filterRow({
          ask,
          companies: ids.length > 1 ? companies : {},
          only: asked === undefined ? entityId : undefined,
          hubs: hubs.ok ? hubs.data.hubs : [],
        })}
      />
      {leftovers?.ok === true ? (
        <HiddenHubs hubs={leftovers.data.hiddenHubs} companies={several} />
      ) : null}
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {returns?.ok === true && shown > 0 ? (
        <ReturnWorkList
          rows={returns.data.items}
          finished={ask.view === 'finished'}
          rightsOf={rightsOf}
          companies={several}
          now={now}
        />
      ) : null}
      {leftovers?.ok === true && shown > 0 ? (
        <LeftoverList
          rows={leftovers.data.items}
          rightsOf={rightsOf}
          companies={several}
          now={now}
        />
      ) : null}
      {list?.ok === true && shown === 0 ? (
        <Nothing
          view={ask.view}
          filtered={
            ask.kind !== undefined ||
            ask.state !== undefined ||
            hubId !== undefined ||
            q !== undefined
          }
          company={company}
        />
      ) : null}
      {list?.ok === true ? (
        <GrowList
          shown={shown}
          steps={steps}
          more={list.data.nextCursor !== null}
          href={withQuery(RETURNS_PATH, { ...kept, show: String(steps + 1) })}
        />
      ) : null}
      {ask.view === 'leftovers' && shown > 0 ? (
        <p className="text-text-muted text-body-dense">{t('leftoverList.noValue')}</p>
      ) : null}
    </Page>
  );
}

/** The filters: the company for a person of several, the hub, and the tab's own. */
async function filterRow({
  ask,
  companies,
  only,
  hubs,
}: {
  ask: ReturnsAsk;
  companies: Readonly<Record<number, string>>;
  /** The company the list stands on while the address names none and it cannot be on all of them. */
  only: number | undefined;
  hubs: readonly { id: string; name: string; kind: string }[];
}): Promise<ListFilter[]> {
  const t = await getTranslations('returns.filters');
  const names = Object.entries(companies);
  return [
    ...(names.length === 0
      ? []
      : [
          {
            param: 'company',
            label: t('company'),
            all: only === undefined ? t('anyCompany') : (companies[only] ?? ''),
            options: names
              .filter(([id]) => Number(id) !== only)
              .map(([value, label]) => ({ value, label })),
          },
        ]),
    ...(ask.view === 'leftovers'
      ? [
          {
            param: 'state',
            label: t('leftovers'),
            all: t('free'),
            options: [
              { value: 'held', label: t('held') },
              { value: 'reused', label: t('reused') },
              { value: 'scrapped', label: t('scrapped') },
            ],
          },
        ]
      : [
          {
            param: 'kind',
            label: t('kind'),
            all: t('anyKind'),
            options: [
              { value: 'customer', label: t('fromCustomers') },
              { value: 'supplier', label: t('toVendors') },
            ],
          },
        ]),
    ...(ask.view === 'finished'
      ? [
          {
            param: 'state',
            label: t('result'),
            all: t('anyResult'),
            options: [
              { value: 'closed', label: t('closed') },
              { value: 'sent', label: t('sent') },
              { value: 'cancelled', label: t('cancelled') },
            ],
          },
        ]
      : []),
    {
      param: 'hub',
      label: t('hub'),
      all: t('anyHub'),
      options: hubs
        .filter((hub) => hub.kind !== 'transit')
        .map((hub) => ({ value: hub.id, label: hub.name })),
    },
  ];
}

/** An empty list says why it is, and what comes next. */
async function Nothing({
  view,
  filtered,
  company,
}: {
  view: ReturnTab;
  filtered: boolean;
  company: string | undefined;
}) {
  const t = await getTranslations('returns.empty');
  if (!filtered) {
    return <EmptyState title={t(`${view}.title`)} message={t(`${view}.note`)} />;
  }
  return (
    <EmptyState
      title={t('noMatch')}
      message={t('noMatchNote')}
      action={
        <Button asChild variant="secondary">
          <Link href={withQuery(RETURNS_PATH, { company, view })}>{t('showAll')}</Link>
        </Button>
      }
    />
  );
}
