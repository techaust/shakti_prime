import {
  hasGrant,
  PAYMENTS_DUE_PAGE_SIZE,
  PAYMENTS_DUE_SORTS,
  PAYMENTS_DUE_VIEWS,
  type CustomerReachDto,
  type PaymentsDuePageDto,
} from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { BarChart } from '@shakti/ui/bar-chart';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { WaitBand } from '@shakti/ui/wait-band';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listPaymentsDue, readCustomerReach } from '../../../../actions/collections';
import { readTallyWorkCounts } from '../../../../actions/reconciliation';
import { CompaniesWaiting } from '../../../../components/finance/companies-waiting';
import { PaymentsDueDownload } from '../../../../components/finance/payments-due-download';
import { PaymentsDueList } from '../../../../components/finance/payments-due-list';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { formatCount, formatRupees } from '../../../../screens/format';
import { readGrown, stepsParam, withQuery } from '../../../../screens/grown-list';
import { moneyCompany, type MoneyCompany } from '../../../../screens/money-company';
import {
  PAYMENTS_DUE_SEARCH_LEAST,
  paymentsDueHref,
  paymentsDuePlace,
  type PaymentsDuePlace,
} from '../../../../screens/payments-due';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-ageing'),
    (await getTranslations('paymentsDue'))('title'),
  );
}

/** The numbers to ring for the rows shown, asked a page at a time; none when they cannot be read. */
async function reachOf(entityId: number, accountIds: readonly string[]) {
  const pages = Array.from(
    { length: Math.ceil(accountIds.length / PAYMENTS_DUE_PAGE_SIZE) },
    (_, i) => accountIds.slice(i * PAYMENTS_DUE_PAGE_SIZE, (i + 1) * PAYMENTS_DUE_PAGE_SIZE),
  );
  const answers = await Promise.all(
    pages.map((ids) => readCustomerReach({ entityId, accountIds: ids })),
  );
  return new Map<string, CustomerReachDto>(
    answers.flatMap((answer) =>
      answer.ok ? answer.data.map((reach) => [reach.accountId, reach] as const) : [],
    ),
  );
}

/**
 * Payments due (`finance.read`, docs/03-roadmap-appendix/phase5.md §7.2): who owes one company,
 * how late their oldest payment is and when they were last reminded, those past 30 days first. The
 * sum under the title and the bars by age hold everything the person may read; the tabs, their
 * counts and the last line hold what the search and the filters leave.
 */
export default async function PaymentsDuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('finance-ageing'));
  const query = await searchParams;
  const company = moneyCompany(screen, query.company);
  const { entityId } = company;
  const [firstBound] = WORKSHOP_DEFAULTS.finance.ageingBucketDays;
  const place = paymentsDuePlace(query);
  const steps = stepsParam(query.show);
  const matches = hasGrant(screen.principal.permissions, 'finance.recon.write', 'entity');

  const [t, due, tally] = await Promise.all([
    getTranslations('paymentsDue'),
    readGrown(steps, ({ limit, cursor }) =>
      listPaymentsDue({
        entityId,
        kind: place.kind,
        view: place.view,
        sort: place.sort,
        ...(place.q === undefined ? {} : { q: place.q }),
        ...(cursor === undefined ? {} : { cursor }),
        limit: Math.min(limit, PAYMENTS_DUE_PAGE_SIZE),
      }),
    ),
    matches ? readTallyWorkCounts({ entityId }) : undefined,
  ]);
  const data = due.ok ? due.data : undefined;
  const failure = firstFailure(due);
  const reach = await reachOf(entityId, data?.items.map((row) => row.accountId) ?? []);
  const toMatch = tally?.ok === true ? tally.data.toMatch : 0;
  const owes = data !== undefined && Number(data.totals.total) > 0;
  const late =
    data === undefined
      ? undefined
      : data.late.customers === 0
        ? t('noneLate', { company: company.name })
        : t('late', {
            owed: formatRupees(data.late.owed),
            count: data.late.customers,
            shown: formatCount(data.late.customers),
            company: company.name,
          });

  return (
    <Page
      title={t('title')}
      description={
        // A reader of their own or their team's orders reads a part of what is owed.
        late === undefined || screen.can('finance.read', 'entity')
          ? late
          : `${late} ${t('ordersYouSee')}`
      }
      secondary={
        owes && hasGrant(screen.principal.permissions, 'reports.export', 'team') ? (
          <PaymentsDueDownload entityId={entityId} kind={place.kind} />
        ) : null
      }
    >
      {toMatch === 0 ? null : (
        <WaitBand
          tone="you"
          title={t('toMatch', { count: toMatch, shown: formatCount(toMatch) })}
          detail={t('toMatchNote')}
          action={
            <Button asChild variant="secondary">
              <Link href={withQuery('/finance/reconciliation', { company: company.param })}>
                {t('openTallyWork')}
              </Link>
            </Button>
          }
        />
      )}
      {data === undefined || !owes ? null : <ByAge data={data} />}
      <PageTabs label={t('tabsLabel')}>
        {PAYMENTS_DUE_VIEWS.map((view) => {
          const count = data?.views[view].customers;
          return (
            <PageTab
              key={view}
              asChild
              current={view === place.view}
              {...(count === undefined ? {} : { count: formatCount(count) })}
              {...(view === 'long_late' && (count ?? 0) > 0
                ? { urgentText: t('longLateUrgent') }
                : {})}
            >
              <Link
                href={paymentsDueHref(company.param, place, { view, show: undefined })}
                scroll={false}
              >
                {t(`tabs.${view}`, { days: firstBound })}
              </Link>
            </PageTab>
          );
        })}
      </PageTabs>
      <ListFilters
        label={t('filters.label')}
        search={{ param: 'q', label: t('filters.searchBy'), least: PAYMENTS_DUE_SEARCH_LEAST }}
        startsOver={['show']}
        filters={[
          {
            param: 'sort',
            label: t('filters.sort'),
            all: t('filters.oldest'),
            options: PAYMENTS_DUE_SORTS.filter((sort) => sort !== 'oldest').map((value) => ({
              value,
              label: t(`filters.${value}`),
            })),
          },
          {
            param: 'kind',
            label: t('filters.kind'),
            all: t('filters.everyone'),
            options: [
              { value: 'customer', label: t('filters.customers') },
              { value: 'dealer', label: t('filters.dealers') },
            ],
          },
          ...(company.choice === undefined
            ? []
            : [{ param: 'company', label: t('filters.company'), ...company.choice }]),
        ]}
      />
      <CompaniesWaiting
        company={company}
        count={async (other) => {
          const read = await listPaymentsDue({ entityId: other, limit: 1 });
          return read.ok ? read.data.views.all.customers : undefined;
        }}
        href={(param) => paymentsDueHref(param, paymentsDuePlace({ view: 'all' }))}
      />
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {data === undefined ? null : data.items.length > 0 ? (
        <PaymentsDueList
          rows={data.items}
          sum={data.views[place.view]}
          company={company.param}
          place={place}
          reach={reach}
        />
      ) : (
        <Nothing data={data} place={place} company={company} />
      )}
      {data === undefined ? null : (
        <GrowList
          shown={data.items.length}
          steps={steps}
          more={data.nextCursor !== null}
          href={paymentsDueHref(company.param, place, { show: String(steps + 1) })}
        />
      )}
    </Page>
  );
}

/** What is owed by how long ago it fell due, whatever the list below is searched for. */
async function ByAge({ data }: { data: PaymentsDuePageDto }) {
  const t = await getTranslations('paymentsDue.ages');
  const [first, second, third] = data.bucketDays;
  const { totals } = data;
  const bars = [
    ['first', t('upTo', { to: first }), totals.first],
    ['second', t('between', { from: first + 1, to: second }), totals.second],
    ['third', t('between', { from: second + 1, to: third }), totals.third],
    ['beyond', t('over', { from: third }), totals.beyond],
  ] as const;
  return (
    <div className="max-w-form">
      <BarChart
        caption={t('title')}
        summary={t('summary', { total: formatRupees(totals.total) })}
        nameLabel={t('age')}
        valueLabel={t('owed')}
        bars={bars.map(([id, name, owed]) => ({
          id,
          name,
          value: Number(owed),
          text: formatRupees(owed),
        }))}
        emptyText={t('none')}
      />
    </div>
  );
}

/** An empty tab says why it is, and where the others are. */
async function Nothing({
  data,
  place,
  company,
}: {
  data: PaymentsDuePageDto;
  place: PaymentsDuePlace;
  company: MoneyCompany;
}) {
  const t = await getTranslations('paymentsDue.empty');
  if (place.q !== undefined || place.kind !== 'all') {
    return (
      <EmptyState
        title={place.q === undefined ? t('noMatch') : t('notFound', { text: place.q })}
        message={t('noMatchNote')}
        action={
          <Button asChild variant="secondary">
            <Link
              href={paymentsDueHref(company.param, place, {
                view: 'all',
                kind: 'all',
                q: undefined,
                show: undefined,
              })}
            >
              {t('showAll')}
            </Link>
          </Button>
        }
      />
    );
  }
  if (data.views.all.customers === 0) {
    return <EmptyState title={t('nobody')} message={t('nobodyNote', { company: company.name })} />;
  }
  const [firstBound] = data.bucketDays;
  return (
    <EmptyState
      title={t(place.view === 'newly_late' ? 'noneNewlyLate' : 'noneLongLate', {
        days: firstBound,
      })}
      message={t('others', {
        count: data.views.all.customers,
        shown: formatCount(data.views.all.customers),
      })}
      action={
        <Button asChild variant="secondary">
          <Link href={paymentsDueHref(company.param, place, { view: 'all', show: undefined })}>
            {t('showAll')}
          </Link>
        </Button>
      }
    />
  );
}
