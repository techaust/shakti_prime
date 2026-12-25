import {
  SEARCH_MIN_CHARS,
  type ExpenseClaimCountsDto,
  type ExpenseClaimSumDto,
} from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { MoneyIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { countExpenseClaims, listExpenseClaims } from '../../../../actions/expense-approval';
import { CompaniesWaiting } from '../../../../components/finance/companies-waiting';
import { ExpenseClaimsList } from '../../../../components/finance/expense-claims-list';
import { GrowList } from '../../../../components/screens/grow-list';
import { ListPlace } from '../../../../components/finance/list-place';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navAnyOf, navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import {
  CLAIM_STATES,
  CLAIM_TABS,
  claimsPlace,
  expenseClaimsHref,
  reimbursementsHref,
  stateAsView,
  type ClaimTab,
} from '../../../../screens/expense-approval';
import { formatCount } from '../../../../screens/format';
import { readGrown, stepsParam } from '../../../../screens/grown-list';
import { moneyCompany } from '../../../../screens/money-company';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-expenses'),
    (await getTranslations('expenseClaims'))('title'),
    navAnyOf('finance-expenses'),
  );
}

const SUM_OF: Readonly<Record<ClaimTab, keyof Omit<ExpenseClaimCountsDto, 'entityId'>>> = {
  waiting: 'waiting',
  others: 'others',
  approved: 'toPay',
};

/**
 * Expense claims (docs/03-roadmap-appendix/phase5.md §8.1), for a holder of
 * `finance.expense.approve` (a team lead's people at the narrowest), `finance.expense.verify` or
 * `finance.payment.write`: the claims that wait for the reader, those that wait for others, and
 * those to be paid; the turned down and the paid back stand under the filter. Only a person who
 * decides claims has the first tab.
 */
export default async function ExpenseClaimsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('finance-expenses'));
  const { can } = screen;
  if (!navAnyOf('finance-expenses').some((g) => can(g.key, g.scope))) notFound();
  const query = await searchParams;
  const company = moneyCompany(screen, query.company);
  const { entityId } = company;
  const decides = can('finance.expense.approve', 'team') || can('finance.expense.verify', 'entity');
  const first = decides ? 'waiting' : 'approved';
  const place = claimsPlace(query, first);
  const older = stateAsView(query.view);
  if (older !== undefined) redirect(expenseClaimsHref(company.param, { ...place, state: older }));

  const steps = stepsParam(query.show);
  const searched = place.q === undefined ? {} : { q: place.q };
  const [t, states, counts, claims] = await Promise.all([
    getTranslations('expenseClaims'),
    getTranslations('finance.expenses.states'),
    countExpenseClaims({ entityId, ...searched }),
    readGrown(steps, ({ cursor }) =>
      listExpenseClaims({
        entityId,
        view: place.state ?? place.tab,
        ...searched,
        cursor: cursor ?? null,
      }),
    ),
  ]);
  const failure = firstFailure(claims);
  const sumOf = (tab: ClaimTab): ExpenseClaimSumDto | undefined =>
    counts.ok ? counts.data[SUM_OF[tab]] : undefined;
  const rows = claims.ok ? claims.data.items : [];

  return (
    <Page
      title={t('title')}
      secondary={
        can('finance.payment.write', 'entity') ? (
          <Button asChild variant="secondary">
            <Link href={reimbursementsHref(company.param)}>
              <MoneyIcon aria-hidden />
              {t('payMonth')}
            </Link>
          </Button>
        ) : null
      }
      tabs={
        <PageTabs label={t('tabsLabel')}>
          {CLAIM_TABS.filter((tab) => decides || tab !== 'waiting').map((tab) => {
            const count = sumOf(tab)?.claims;
            return (
              <PageTab
                key={tab}
                asChild
                current={place.state === undefined && tab === place.tab}
                {...(count === undefined ? {} : { count: formatCount(count) })}
                {...(tab === 'waiting' && (count ?? 0) > 0
                  ? { urgentText: t('waitingUrgent') }
                  : {})}
              >
                <Link href={expenseClaimsHref(company.param, { tab, q: place.q })} scroll={false}>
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
        search={{ param: 'q', label: t('filters.searchBy'), least: SEARCH_MIN_CHARS }}
        startsOver={['show']}
        filters={[
          {
            param: 'state',
            label: t('filters.state'),
            all: t('filters.byTab'),
            options: CLAIM_STATES.map((value) => ({ value, label: states(value) })),
          },
          ...(company.choice === undefined
            ? []
            : [{ param: 'company', label: t('filters.company'), ...company.choice }]),
        ]}
      />
      <CompaniesWaiting
        company={company}
        count={async (other) => {
          const read = await countExpenseClaims({ entityId: other });
          return read.ok ? read.data[SUM_OF[first]].claims : undefined;
        }}
        href={(param) => expenseClaimsHref(param, { tab: first })}
      />
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {claims.ok ? (
        <ListPlace label={t('title')}>
          {rows.length > 0 ? (
            <ExpenseClaimsList
              rows={rows}
              sum={place.state === undefined ? sumOf(place.tab) : undefined}
              company={company.param}
              place={place}
              now={new Date()}
            />
          ) : place.q !== undefined ? (
            <EmptyState
              title={t('empty.search.title', { text: place.q })}
              message={t('empty.search.note')}
              action={
                <Button asChild variant="secondary">
                  <Link href={expenseClaimsHref(company.param, { ...place, q: undefined })}>
                    {t('empty.search.clear')}
                  </Link>
                </Button>
              }
            />
          ) : (
            <EmptyState
              title={
                place.state === undefined
                  ? t(`empty.${place.tab}.title`)
                  : t('empty.state.title', { state: states(place.state) })
              }
              message={t(`empty.${place.state === undefined ? place.tab : 'state'}.note`)}
            />
          )}
        </ListPlace>
      ) : null}
      {claims.ok ? (
        <GrowList
          shown={rows.length}
          steps={steps}
          more={claims.data.nextCursor !== null}
          href={expenseClaimsHref(company.param, { ...place, show: String(steps + 1) })}
        />
      ) : null}
    </Page>
  );
}
