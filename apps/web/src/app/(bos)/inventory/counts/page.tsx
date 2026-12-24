import { hasGrant, type CountWorkView } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  listCountWork,
  listHubNames,
  readCountDifferences,
  readCountTabs,
} from '../../../../actions/stock-work';
import { CountsList, type CountRights } from '../../../../components/inventory/counts/counts-list';
import { StartCount } from '../../../../components/inventory/counts/start-count';
import { tabCount } from '../../../../components/inventory/stock-tabs';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navAnyOf, navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { readGrown, stepsParam, withQuery } from '../../../../screens/grown-list';
import { firstFailure } from '../../../../screens/result';
import { countsAsk, statesOf } from '../../../../screens/stock-counts';

export const dynamic = 'force-dynamic';

const PATH = '/inventory/counts';
const VIEWS = ['open', 'finished'] as const satisfies readonly CountWorkView[];

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-counts'),
    (await getTranslations('inventory.counts'))('title'),
  );
}

/**
 * Stock counts (docs/03-roadmap-appendix/phase3.md §7.3): what is being counted or reviewed, and
 * what is finished with its result, for a reader of stock or a counter, over the companies of the
 * top bar. A counter (`inventory.count.record`) opens a count to count it; the Inventory Manager
 * (`inventory.stock.adjust`) starts counts and opens their review. `?state=` names one state and
 * opens the tab that holds it.
 */
export default async function StockCountsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('inventory-counts'));
  if (!navAnyOf('inventory-counts').some((g) => can(g.key, g.scope))) notFound();
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const several = principal.entityIds.length > 1;
  const scope = asked === undefined ? {} : { entityId: asked };
  const { view, state } = countsAsk(query.view, query.state);
  // A state named alone opens its tab; the filter then keeps to that tab.
  if (state !== undefined && query.view !== view) {
    redirect(
      withQuery(PATH, {
        company: asked === undefined ? undefined : String(asked),
        view,
        state,
      }) as Route,
    );
  }
  const steps = stepsParam(query.show);

  const rightsIn = (entityId: number): CountRights => {
    const grants =
      access.entities.find((entity) => entity.entityId === entityId)?.grants ??
      principal.permissions;
    return {
      count: hasGrant(grants, 'inventory.count.record', 'entity'),
      review: hasGrant(grants, 'inventory.stock.adjust', 'entity'),
    };
  };
  const names = companyNames(access);
  const nameOf = (id: number) => names[id] ?? String(id);
  // The companies this person starts counts in.
  const starts = principal.entityIds.filter((id) => rightsIn(id).review);

  const [t, tabs, list, hubs] = await Promise.all([
    getTranslations('inventory.counts'),
    readCountTabs(scope),
    readGrown(steps, (page) =>
      listCountWork({ ...scope, view, ...(state === undefined ? {} : { state }), ...page }),
    ),
    starts.length === 0 ? undefined : listHubNames(),
  ]);
  const rows = list.ok ? list.data.items : [];
  const failure = firstFailure(list);
  const reviews = rows.filter((row) => row.state === 'review' && rightsIn(row.entityId).review);
  // Read apart, so that a counter's page holds no such number at all.
  const differences = await readCountDifferencesOf(reviews.map((row) => row.id));
  const kept = {
    company: asked === undefined ? undefined : String(asked),
    view,
    state,
  };
  const counts = tabs.ok ? tabs.data : { open: null, finished: null };
  const working = principal.entityIds.some((id) => rightsIn(id).count || rightsIn(id).review);

  return (
    <Page
      title={t('title')}
      description={t('about')}
      {...(starts.length === 0
        ? {}
        : {
            primary: (
              <StartCount
                companies={starts.map((id) => ({ id, name: nameOf(id) }))}
                company={asked !== undefined && starts.includes(asked) ? asked : starts[0]}
                hubs={
                  hubs?.ok === true
                    ? hubs.data.hubs
                        .filter((hub) => hub.kind !== 'transit')
                        .map((hub) => ({ id: hub.id, name: hub.name }))
                    : []
                }
              />
            ),
          })}
      tabs={
        <PageTabs label={t('sections')}>
          {VIEWS.map((tab) => {
            const count = tabCount(counts[tab]);
            return (
              <PageTab
                key={tab}
                asChild
                current={tab === view}
                {...(count === undefined ? {} : { count })}
                {...(tab === 'open' && working && (counts.open ?? 0) > 0
                  ? { urgentText: t('openUrgent') }
                  : {})}
              >
                <Link
                  href={
                    withQuery(PATH, {
                      company: kept.company,
                      view: tab,
                    }) as Route
                  }
                >
                  {t(`tabs.${tab}`)}
                </Link>
              </PageTab>
            );
          })}
        </PageTabs>
      }
    >
      <ListFilters
        label={t('filters')}
        filters={[
          ...(several
            ? [
                {
                  param: 'company',
                  label: t('company'),
                  all: t('anyCompany'),
                  options: principal.entityIds.map((id) => ({
                    value: String(id),
                    label: nameOf(id),
                  })),
                },
              ]
            : []),
          {
            param: 'state',
            label: t('state'),
            all: t('allStates'),
            options: statesOf(view).map((each) => ({ value: each, label: t(`states.${each}`) })),
          },
        ]}
      />
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {rows.length > 0 ? (
        <>
          <CountsList
            rows={rows}
            view={view}
            rightsIn={rightsIn}
            differ={differences}
            companies={several && asked === undefined ? names : undefined}
          />
          {view === 'open' ? <p className="text-text-muted">{t('hiddenNote')}</p> : null}
        </>
      ) : null}
      {list.ok && rows.length === 0 ? (
        state === undefined ? (
          <EmptyState title={t(`empty.${view}.title`)} message={t(`empty.${view}.note`)} />
        ) : (
          <EmptyState
            title={t('empty.noMatch')}
            message={t('empty.noMatchNote')}
            action={
              <Button asChild variant="secondary">
                <Link href={withQuery(PATH, { ...kept, view, state: undefined }) as Route}>
                  {t('empty.showAll')}
                </Link>
              </Button>
            }
          />
        )
      ) : null}
      {list.ok ? (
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

/** How many items differ in each count that waits for review; none when there is nothing to ask. */
async function readCountDifferencesOf(
  countIds: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  if (countIds.length === 0) return new Map();
  const answer = await readCountDifferences({ countIds: countIds.slice(0, 100) });
  return new Map(
    answer.ok ? answer.data.counts.map((count) => [count.countId, count.itemsDiffer]) : [],
  );
}
