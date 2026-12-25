import type { ClaimWorkView } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { listClaimWork, readClaimTabs } from '../../../../actions/return-work';
import { ClaimWorkList } from '../../../../components/inventory/claim-work-list';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters, type ListFilter } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { readGrown, searchParam, stepsParam, withQuery } from '../../../../screens/grown-list';
import { firstFailure } from '../../../../screens/result';
import { tabCount } from '../../../../screens/tab-count';
import {
  CLAIM_NEW_PATH,
  CLAIM_TABS,
  CLAIMS_PATH,
  claimsAsk,
  type ClaimsAsk,
} from '../../../../screens/warranty';
import { grantsIn } from '../dispatch/read';
import { listedCompany, stockCompanies } from '../returns/companies';
import { claimRights } from './companies';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-warranty'),
    (await getTranslations('warranty'))('title'),
  );
}

/**
 * Warranty claims (docs/03-roadmap-appendix/phase3.md §7.5), by who has the next move: us, the
 * vendor, or nobody. The lists cover the companies of the top bar the person reads stock in, or the
 * one `?company=` names; `?state=` narrows a tab, and alone it opens the tab that holds it.
 */
export default async function WarrantyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-warranty'));
  const query = await searchParams;
  const companies = stockCompanies(principal, access.entities);
  const ids = Object.keys(companies).map(Number);
  const asked = companyParam(query.company);
  if (ids.length === 0 || (asked !== undefined && !(asked in companies))) notFound();
  const entityId = listedCompany(asked, ids, principal.entityIds);
  const scope = entityId === undefined ? {} : { entityId };
  const company = asked === undefined ? undefined : String(asked);
  const ask = claimsAsk(query.view, query.state);
  // The tabs and the filters read the address, so one that names a state alone gets its tab.
  if (query.view === undefined && query.state !== undefined) {
    redirect(withQuery(CLAIMS_PATH, { company, ...ask, q: searchParam(query.q, 1) }));
  }
  const q = searchParam(query.q, 1);
  const steps = stepsParam(query.show);
  const [t, tabs, list] = await Promise.all([
    getTranslations('warranty'),
    readClaimTabs(scope),
    readGrown(steps, (page) =>
      listClaimWork({ ...scope, ...ask, ...(q === undefined ? {} : { q }), ...page }),
    ),
  ]);
  const rows = list.ok ? list.data.items : [];
  const failure = firstFailure(list);
  const counts: Record<ClaimWorkView, number | null> = tabs.ok
    ? {
        with_us: tabs.data.withUs,
        with_vendor: tabs.data.withVendor,
        finished: tabs.data.finished,
      }
    : { with_us: null, with_vendor: null, finished: null };
  const rightsOf = (id: number) => claimRights(grantsIn(principal, access, id));
  const works = ids.some((id) => rightsOf(id).works);
  const settles = ids.some((id) => rightsOf(id).settles);
  // What a tab holds for this person now: what waits for us, and the vendors to ask.
  const needs: Partial<Record<ClaimWorkView, string>> = {
    ...(works && (counts.with_us ?? 0) > 0 ? { with_us: t('withUsUrgent') } : {}),
    ...(settles && tabs.ok && tabs.data.askVendor > 0
      ? { with_vendor: t('askVendorUrgent', { count: tabs.data.askVendor }) }
      : {}),
  };

  return (
    <Page
      title={t('title')}
      description={t('about')}
      {...(works
        ? {
            primary: (
              <Button asChild>
                <Link href={withQuery(CLAIM_NEW_PATH, { company })}>
                  <AddIcon aria-hidden />
                  {t('start')}
                </Link>
              </Button>
            ),
          }
        : {})}
      tabs={
        <PageTabs label={t('sections')}>
          {(Object.keys(CLAIM_TABS) as ClaimWorkView[]).map((tab) => {
            const count = tabCount(counts[tab]);
            return (
              <PageTab
                key={tab}
                asChild
                current={tab === ask.view}
                {...(count === undefined ? {} : { count })}
                {...(needs[tab] === undefined ? {} : { urgentText: needs[tab] })}
              >
                <Link href={withQuery(CLAIMS_PATH, { company, view: tab }) as Route}>
                  {t(`tabs.${tab}`)}
                </Link>
              </PageTab>
            );
          })}
        </PageTabs>
      }
    >
      <Filters
        ask={ask}
        companies={ids.length > 1 ? companies : {}}
        only={asked === undefined ? entityId : undefined}
      />
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {rows.length > 0 ? (
        <ClaimWorkList
          rows={rows}
          view={ask.view}
          rightsOf={rightsOf}
          companies={ids.length > 1 && entityId === undefined ? companies : undefined}
          now={new Date()}
        />
      ) : null}
      {list.ok && rows.length === 0 ? (
        ask.state === undefined && q === undefined ? (
          <EmptyState title={t(`empty.${ask.view}.title`)} message={t(`empty.${ask.view}.note`)} />
        ) : (
          <EmptyState
            title={t('empty.noMatch')}
            message={t('empty.noMatchNote')}
            action={
              <Button asChild variant="secondary">
                <Link href={withQuery(CLAIMS_PATH, { company, view: ask.view })}>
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
          href={withQuery(CLAIMS_PATH, { company, ...ask, q, show: String(steps + 1) })}
        />
      ) : null}
    </Page>
  );
}

/** The search, the company for a person of several, and what a claim waits for or how it ended. */
async function Filters({
  ask,
  companies,
  only,
}: {
  ask: ClaimsAsk;
  companies: Readonly<Record<number, string>>;
  /** The company the list stands on while the address names none and it cannot be on all of them. */
  only: number | undefined;
}) {
  const t = await getTranslations('warranty.filters');
  const names = Object.entries(companies);
  const filters: ListFilter[] = [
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
    ...(CLAIM_TABS[ask.view].length === 1
      ? []
      : [
          {
            param: 'state',
            label: ask.view === 'finished' ? t('result') : t('waitsFor'),
            all: ask.view === 'finished' ? t('anyResult') : t('anything'),
            options: CLAIM_TABS[ask.view].map((state) => ({
              value: state,
              label: t(`states.${state}`),
            })),
          },
        ]),
  ];
  return (
    <ListFilters
      label={t('label')}
      search={{ param: 'q', label: t('findClaim'), hint: t('hintClaim'), least: 1 }}
      filters={filters}
    />
  );
}
