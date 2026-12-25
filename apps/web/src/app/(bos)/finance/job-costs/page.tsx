import {
  JOB_COST_PAGE_SIZE,
  SEARCH_MIN_CHARS,
  type JobCostPageDto,
  type JobCostRowDto,
  type JobCostSummaryDto,
  type JobsOverBudgetPageDto,
} from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  listJobCosts,
  listJobsOverBudget,
  readJobCostSummary,
} from '../../../../actions/job-costs';
import { JobTotals } from '../../../../components/finance/job-totals';
import { dayValues } from '../../../../components/finance/day';
import { JobsList } from '../../../../components/finance/jobs-list';
import { GrowList } from '../../../../components/screens/grow-list';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { ListFilters, type ListFilter } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { SALES_ORDER_STATES, SEGMENTS } from '../../../../screens/contract-values';
import { formatCount, formatDate, formatRupees } from '../../../../screens/format';
import { readGrown, stepsParam } from '../../../../screens/grown-list';
import { istToday } from '../../../../screens/ist';
import {
  JOB_COST_VIEWS,
  jobCostPlace,
  jobCostsHref,
  jobPeriod,
  marginShareText,
  namesDays,
  periodMonths,
  type JobCostPlace,
  type JobPeriod,
} from '../../../../screens/job-costs';
import { moneyCompany } from '../../../../screens/money-company';
import { monthNamer } from '../../../../screens/month-name';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-job-costs'),
    (await getTranslations('jobCosts'))('title'),
  );
}

/**
 * Job costs (docs/03-roadmap-appendix/phase5.md §8.2): the guard asks `finance.cost.read` and
 * `finance.read`, so no cost or margin reaches anyone else. One company's jobs confirmed in a
 * period: those that used more material than their budget first, then every job, and the totals by
 * business line, by engineer and, for a reader of every company, by company.
 */
export default async function JobCostsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('finance-job-costs'));
  const query = await searchParams;
  const company = moneyCompany(screen, query.company);
  const { entityId, param } = company;
  const readsEveryCompany =
    screen.can('finance.cost.read', 'all') && screen.can('finance.read', 'all');
  const today = istToday(new Date());
  const place = jobCostPlace(query, readsEveryCompany, today);
  if (namesDays(query)) redirect(jobCostsHref(param, place));
  const { view, engineerId } = place;
  const steps = stepsParam(query.show);
  const lists = view === 'over' || view === 'jobs';
  const period = place.period === undefined ? {} : { from: place.period.from, to: place.period.to };
  const asked = {
    entityId,
    ...period,
    ...(place.segment === undefined ? {} : { segment: place.segment }),
    ...(engineerId === undefined ? {} : { engineerId }),
    ...(place.state === undefined ? {} : { state: place.state }),
    ...(place.q === undefined ? {} : { q: place.q }),
  };
  // The totals hold the whole period whatever they are grouped by; the engineers' name the one
  // whose jobs are asked for as well.
  const by = !lists ? view : engineerId === undefined ? 'segment' : 'engineer';
  const read = ({ limit, cursor }: { limit: number; cursor?: string }) => ({
    ...asked,
    limit: Math.min(limit, JOB_COST_PAGE_SIZE),
    ...(cursor === undefined ? {} : { cursor }),
  });
  const [t, nameOf, over, jobs, summary] = await Promise.all([
    getTranslations('jobCosts'),
    monthNamer(),
    // The other tabs ask for one row, for the counts that come with it.
    view === 'over'
      ? readGrown<JobCostRowDto, JobsOverBudgetPageDto>(steps, (page) =>
          listJobsOverBudget(read(page)),
        )
      : listJobsOverBudget({ ...asked, limit: 1 }),
    view === 'jobs'
      ? readGrown<JobCostRowDto, JobCostPageDto>(steps, (page) => listJobCosts(read(page)))
      : undefined,
    readJobCostSummary({ ...(view === 'company' ? {} : { entityId }), ...period, by }),
  ]);
  const list = view === 'over' ? over : jobs;
  const rows = list?.ok === true ? list.data : undefined;
  const totals = summary.ok ? summary.data : undefined;
  const failure = lists
    ? list === undefined
      ? undefined
      : firstFailure(list)
    : firstFailure(summary);
  const counts = over.ok ? { over: over.data.jobsOver, jobs: over.data.jobs } : undefined;
  const views = JOB_COST_VIEWS.filter((v) => v !== 'company' || readsEveryCompany);

  return (
    <Page
      title={t('title')}
      description={totals === undefined ? undefined : <Summary summary={totals} />}
      tabs={
        <PageTabs label={t('tabsLabel')}>
          {views.map((v) => {
            const count = v === 'over' || v === 'jobs' ? counts?.[v] : undefined;
            return (
              <PageTab
                key={v}
                asChild
                current={v === view}
                {...(count === undefined ? {} : { count: formatCount(count) })}
                {...(v === 'over' && (count ?? 0) > 0 ? { urgentText: t('overUrgent') } : {})}
              >
                <Link href={jobCostsHref(param, { ...place, view: v })} scroll={false}>
                  {t(`views.${v}`)}
                </Link>
              </PageTab>
            );
          })}
        </PageTabs>
      }
    >
      <Filters
        place={place}
        today={today}
        nameOf={nameOf}
        engineers={
          engineerId !== undefined && totals?.by === 'engineer' ? totals.groups : undefined
        }
        choice={view === 'company' ? undefined : company.choice}
      />
      {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      {rows === undefined ? null : rows.items.length > 0 ? (
        <JobsList caption={t(`caption.${view === 'over' ? 'over' : 'jobs'}`)} rows={rows.items} />
      ) : (
        <Nothing
          place={place}
          company={param}
          jobs={counts?.jobs ?? 0}
          lastYear={jobPeriod('last12', today)}
        />
      )}
      {rows === undefined ? null : (
        <GrowList
          shown={rows.items.length}
          steps={steps}
          more={rows.nextCursor !== null}
          href={jobCostsHref(param, { ...place, show: String(steps + 1) })}
        />
      )}
      {view === 'over' || view === 'jobs' || totals === undefined ? null : totals.groups.length >
        0 ? (
        <JobTotals
          view={view}
          summary={totals}
          company={param}
          place={place}
          companies={companyNames(screen.access)}
        />
      ) : (
        <EmptyState title={t('empty.jobs')} message={t('empty.jobsNote')} />
      )}
    </Page>
  );
}

/** What the whole period holds, whatever the tab or the filters: how much is billed and what is left of it. */
async function Summary({ summary }: { summary: JobCostSummaryDto }) {
  const t = await getTranslations('jobCosts');
  const { from, to, total } = summary;
  const billed = total.jobs - total.noRevenueJobs;
  return (
    <>
      {t.rich('period', {
        fromDay: formatDate(from),
        toDay: formatDate(to),
        from: dayValues(from).time,
        to: dayValues(to).time,
      })}{' '}
      {total.jobs === 0
        ? null
        : billed === 0
          ? t(total.creditedJobs === 0 ? 'noneBilled' : 'noneBilledNow', {
              count: total.jobs,
              jobs: formatCount(total.jobs),
            })
          : t.rich('billed', {
              // A loss keeps its minus sign beside it.
              sum: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
              count: total.jobs,
              done: billed,
              billed: formatCount(billed),
              jobs: formatCount(total.jobs),
              revenue: formatRupees(total.revenue),
              margin: formatRupees(total.margin),
              share: marginShareText(total.marginShareBp) ?? '',
            })}
    </>
  );
}

/** The period, the business line and the order's state, which apply at once. */
async function Filters({
  place,
  today,
  nameOf,
  engineers,
  choice,
}: {
  place: JobCostPlace;
  today: string;
  nameOf: (month: string) => string;
  /** The engineers of the period, when the list is one engineer's. */
  engineers: JobCostSummaryDto['groups'] | undefined;
  choice: { all: string; options: { value: string; label: string }[] } | undefined;
}) {
  const [t, lines, money] = await Promise.all([
    getTranslations('jobCosts'),
    getTranslations('finance.terms.segments'),
    getTranslations('money'),
  ]);
  const months = periodMonths(today).map((month) => ({ value: month, label: nameOf(month) }));
  const { period } = place;
  // An older link's two days stand among the choices while they are the one in force.
  const typed = period?.key.includes('_') === true ? [period] : [];
  const filters: ListFilter[] = [
    {
      param: 'period',
      label: t('filters.period'),
      all: t('filters.thisMonth'),
      options: [
        ...typed.map(({ key, from, to }) => ({
          value: key,
          label: t('filters.days', { from: formatDate(from), to: formatDate(to) }),
        })),
        { value: 'last3', label: t('filters.last3') },
        { value: 'last12', label: t('filters.last12') },
        ...months,
      ],
    },
  ];
  if (place.view === 'over' || place.view === 'jobs') {
    filters.push(
      {
        param: 'segment',
        label: t('filters.segment'),
        all: t('filters.allSegments'),
        options: [
          ...SEGMENTS.map((value) => ({ value, label: lines(value) })),
          { value: 'none', label: t('noSegment') },
        ],
      },
      {
        param: 'state',
        label: t('filters.state'),
        all: t('filters.allStates'),
        options: SALES_ORDER_STATES.filter((s) => s !== 'draft').map((value) => ({
          value,
          label: t(`states.${value}`),
        })),
      },
    );
    if (place.engineerId !== undefined) {
      const named = (engineers ?? []).map((group) => ({
        value: group.key,
        label: group.key === 'none' ? t('noEngineer') : (group.name ?? t('hidden')),
      }));
      const { engineerId } = place;
      filters.push({
        param: 'engineer',
        label: t('filters.engineer'),
        all: t('filters.allEngineers'),
        // One with no job in this period is still the choice in force.
        options: named.some((option) => option.value === engineerId)
          ? named
          : [{ value: engineerId, label: t('filters.oneEngineer') }, ...named],
      });
    }
  }
  if (choice !== undefined) filters.push({ param: 'company', label: money('company'), ...choice });
  // The totals hold the whole period, so only the lists of jobs are searched.
  const search = { param: 'q', label: t('filters.searchBy'), least: SEARCH_MIN_CHARS };
  return (
    <ListFilters
      label={t('filters.label')}
      {...(place.view === 'over' || place.view === 'jobs' ? { search } : {})}
      startsOver={['show']}
      filters={filters}
    />
  );
}

/** An empty list says why it is, and where the others are. */
async function Nothing({
  place,
  company,
  jobs,
  lastYear,
}: {
  place: JobCostPlace;
  company: string | undefined;
  /** How many jobs the period and the filters hold in all. */
  jobs: number;
  lastYear: JobPeriod | undefined;
}) {
  const t = await getTranslations('jobCosts.empty');
  if (place.view === 'over' && jobs > 0) {
    return (
      <EmptyState
        title={t('over')}
        message={t('overNote', { count: jobs, shown: formatCount(jobs) })}
        action={
          <Button asChild variant="secondary">
            <Link href={jobCostsHref(company, { ...place, view: 'jobs' })}>{t('showAll')}</Link>
          </Button>
        }
      />
    );
  }
  if (place.q !== undefined) {
    return (
      <EmptyState
        title={t('notFound', { text: place.q })}
        message={t('notFoundNote')}
        action={
          <Button asChild variant="secondary">
            <Link href={jobCostsHref(company, { ...place, view: 'jobs', q: undefined })}>
              {t('showAll')}
            </Link>
          </Button>
        }
      />
    );
  }
  const filtered =
    place.segment !== undefined || place.state !== undefined || place.engineerId !== undefined;
  return (
    <EmptyState
      title={t(filtered ? 'filtered' : 'jobs')}
      message={t(filtered ? 'filteredNote' : 'jobsNote')}
      action={
        <Button asChild variant="secondary">
          <Link
            href={jobCostsHref(
              company,
              filtered
                ? { view: place.view, period: place.period }
                : { view: 'jobs', period: lastYear },
            )}
          >
            {t(filtered ? 'showAll' : 'lastYear')}
          </Link>
        </Button>
      }
    />
  );
}
