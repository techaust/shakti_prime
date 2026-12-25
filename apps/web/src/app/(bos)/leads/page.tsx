import type { LeadView } from '@shakti/contracts';
import { leadViewsOf } from '@shakti/domain';
import { Button, EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { leadFormOptions } from '../../../actions/crm';
import { countLeadViews, listLeadHolders, listLeadRows } from '../../../actions/leads-list';
import { leadsHeaderActions } from '../../../components/leads/header-actions';
import { LeadsList } from '../../../components/leads/leads-list';
import { CountedLeadsTabs, LeadsTabs } from '../../../components/leads/leads-tabs';
import { LeadsViewSwitch } from '../../../components/leads/view-switch';
import { FailureLater } from '../../../components/screens/failure-later';
import { SavedFilters } from '../../../components/screens/saved-filters';
import { ListFilters } from '../../../components/shell/list-filters';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { SEARCH_MIN_CHARS, SEGMENTS } from '../../../screens/contract-values';
import { stageChoices } from '../../../screens/lead-board';
import { LEADS_PARAMS, leadsAddress, leadsHref } from '../../../screens/leads-list';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('leads'), (await getTranslations('leads'))('title'));
}

/**
 * Leads (docs/runs/phase7/vs-customers.md, point 9): the list opens on what needs a person, with its
 * views, its search and its filters in the address, so that Back, a bookmark and another screen's
 * link all open the same leads.
 */
export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('leads'));
  const query = await searchParams;
  const t = await getTranslations('leadsList');
  const leads = await getTranslations('leads');
  const views = leadViewsOf(principal);
  const { view: asked, filters } = leadsAddress(query);
  const view = views.find((one) => one === asked) ?? views[0] ?? 'open';
  const own = views.includes('to_call');
  // The counts are the dearer read, so nothing waits for them: the tabs and the list's foot say them
  // once they are here.
  const counts = countLeadViews(filters).then((found) => (found.ok ? found.data : undefined));
  const [page, options, holders] = await Promise.all([
    listLeadRows({ view, ...filters }),
    leadFormOptions(),
    listLeadHolders(),
  ]);
  const pipelines = options.ok ? options.data.pipelines : [];
  const people = holders.ok ? holders.data : [];
  const tabs = { views, current: view, query, converters: can('crm.lead.assign', 'team') };
  const narrowed = Object.keys(filters).length > 0;
  return (
    <Page
      title={leads('title')}
      {...await leadsHeaderActions(principal.permissions)}
      more={<SavedFilters screen="leads" params={LEADS_PARAMS} />}
      tabs={
        <Suspense fallback={<LeadsTabs {...tabs} />}>
          <CountedLeadsTabs {...tabs} counts={counts} />
        </Suspense>
      }
    >
      <div className="flex min-w-0 items-start justify-between gap-3 max-md:flex-col-reverse max-md:items-stretch md:flex-wrap">
        <ListFilters
          label={t('filtersLabel')}
          search={{ param: 'q', label: t('searchHint'), least: SEARCH_MIN_CHARS }}
          filters={[
            ...(own || people.length === 0
              ? []
              : [
                  {
                    param: 'with',
                    label: t('with'),
                    all: t('anyone'),
                    options: people.map((person) => ({ value: person.id, label: person.name })),
                  },
                ]),
            {
              param: 'stage',
              label: t('stage'),
              all: t('anyStage'),
              options: stageChoices(pipelines),
            },
            {
              param: 'work',
              label: t('work'),
              all: t('anyWork'),
              options: SEGMENTS.map((segment) => ({
                value: segment,
                label: t(`workName.${segment}`),
              })),
            },
          ]}
        />
        <LeadsViewSwitch current="list" keep={{ q: filters.q, with: filters.ownerId }} />
      </div>
      {filters.sourceId === undefined && filters.campaign === undefined ? null : (
        <p className="text-text-muted">
          {t('onlySource')}{' '}
          <Link
            href={leadsHref(query, { source: '', campaign: '' })}
            className="text-accent-text underline-offset-4 hover:underline"
          >
            {t('everySource')}
          </Link>
        </p>
      )}
      {page.ok ? (
        <>
          {page.data.searchCapped ? <p className="text-text-muted">{t('capped')}</p> : null}
          <LeadsList
            initial={page.data}
            view={view}
            filters={filters}
            own={own}
            companies={principal.entityIds.length > 1 ? companyNames(access) : undefined}
            total={counts.then((all) => all?.find((one) => one.view === view))}
            empty={
              <NoLeads
                view={view}
                narrowed={narrowed}
                canAdd={can('crm.lead.write', 'own') && can('crm.account.write', 'own')}
                openHref={leadsHref({}, { view: 'open' })}
              />
            }
          />
        </>
      ) : (
        <FailureLater failure={firstFailure(page)} />
      )}
    </Page>
  );
}

/** What an empty view says, with the one thing to do next. */
async function NoLeads({
  view,
  narrowed,
  canAdd,
  openHref,
}: {
  view: LeadView;
  narrowed: boolean;
  canAdd: boolean;
  openHref: ReturnType<typeof leadsHref>;
}): Promise<ReactNode> {
  const t = await getTranslations('leadsList');
  const leads = await getTranslations('leads');
  if (narrowed) return <EmptyState message={t('empty.filtered')} />;
  if (view === 'open') {
    return (
      <EmptyState
        message={t(canAdd ? 'empty.allOpen' : 'empty.openReadOnly')}
        {...(canAdd
          ? {
              action: (
                <Button asChild>
                  <Link href="/leads/new">{leads('add')}</Link>
                </Button>
              ),
            }
          : {})}
      />
    );
  }
  return (
    <EmptyState
      message={t(`empty.${view}`)}
      {...(view === 'closed' || view === 'later'
        ? {}
        : {
            action: (
              <Button asChild variant="secondary">
                <Link href={openHref}>{t('seeOpen')}</Link>
              </Button>
            ),
          })}
    />
  );
}
