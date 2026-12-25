'use client';

import type {
  JobCostGroupDto,
  JobCostPageDto,
  JobCostRowDto,
  JobCostSummaryDto,
  Segment,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  DateInput,
  EmptyState,
  Field,
  Select,
  StatusBadge,
  type DataGridColumn,
} from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { SyntheticEvent } from 'react';
import { JOB_COST_TYPES, SALES_ORDER_STATES, SEGMENTS } from '../../screens/contract-values';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import {
  JOB_COST_VIEWS,
  jobCostHref,
  jobCostsHref,
  marginShareText,
  type JobCostParams,
  type JobCostView,
} from '../../screens/job-costs';
import { formText } from '../screens/form-data';

export type JobCostsData =
  | { view: 'jobs'; page: JobCostPageDto }
  | { view: Exclude<JobCostView, 'jobs'>; summary: JobCostSummaryDto };

/**
 * `/finance/job-costs` (FN6, docs/03-roadmap-appendix/phase5.md §8.2, PRD FIN-05): a company's jobs
 * confirmed in a period, each with its cost by kind, budget, revenue without GST and margin, or
 * the period's totals by business line, by company (a reader of every company) or by engineer.
 * Read only with `finance.cost.read` and `finance.read`; every figure is the server's.
 */
export function JobCostsScreen({
  entityId,
  companies,
  params,
  readsEveryCompany,
  data,
}: {
  entityId: number;
  /** The companies the caller may choose between, by id. */
  companies: Record<number, string>;
  params: JobCostParams;
  readsEveryCompany: boolean;
  data: JobCostsData;
}) {
  const t = useTranslations('finance.jobCosts');
  const tf = useTranslations('finance');
  const router = useRouter();
  const ids = Object.keys(companies).map(Number);
  const views = JOB_COST_VIEWS.filter((v) => v !== 'company' || readsEveryCompany);
  const period = data.view === 'jobs' ? data.page : data.summary;
  const segmentName = (segment: string | null) =>
    segment === null || segment === 'none'
      ? t('noSegment')
      : tf(`terms.segments.${segment as Segment}`);

  function apply(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const view = formText(form, 'view') as JobCostView;
    const from = formText(form, 'from');
    const to = formText(form, 'to');
    const segment = formText(form, 'segment');
    const state = formText(form, 'state');
    router.push(
      jobCostsHref(Number(formText(form, 'company') || entityId), {
        view,
        ...(from !== '' && to !== '' ? { from, to } : {}),
        ...(view === 'jobs' && segment !== ''
          ? { segment: segment as JobCostParams['segment'] }
          : {}),
        ...(view === 'jobs' && state !== '' ? { state: state as JobCostParams['state'] } : {}),
        ...(view === 'jobs' && params.engineerId !== undefined
          ? { engineerId: params.engineerId }
          : {}),
      }),
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <form onSubmit={apply} className="flex flex-col gap-3" aria-label={t('filters')}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ids.length > 1 ? (
            <Field id="job-costs-company" label={t('company')}>
              <Select name="company" defaultValue={String(entityId)}>
                {ids.map((id) => (
                  <option key={id} value={id}>
                    {companies[id]}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field id="job-costs-view" label={t('view')}>
            <Select name="view" defaultValue={params.view}>
              {views.map((v) => (
                <option key={v} value={v}>
                  {t(`views.${v}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="job-costs-from" label={t('from')} helper={t('periodHint')}>
            <DateInput
              name="from"
              {...(params.from === undefined ? {} : { defaultValue: params.from })}
            />
          </Field>
          <Field id="job-costs-to" label={t('to')}>
            <DateInput
              name="to"
              {...(params.to === undefined ? {} : { defaultValue: params.to })}
            />
          </Field>
          {params.view === 'jobs' ? (
            <>
              <Field id="job-costs-segment" label={t('segment')}>
                <Select name="segment" defaultValue={params.segment ?? ''}>
                  <option value="">{t('allSegments')}</option>
                  {SEGMENTS.map((s) => (
                    <option key={s} value={s}>
                      {segmentName(s)}
                    </option>
                  ))}
                  <option value="none">{t('noSegment')}</option>
                </Select>
              </Field>
              <Field id="job-costs-state" label={t('state')}>
                <Select name="state" defaultValue={params.state ?? ''}>
                  <option value="">{t('allStates')}</option>
                  {SALES_ORDER_STATES.filter((s) => s !== 'draft').map((s) => (
                    <option key={s} value={s}>
                      {t(`states.${s}`)}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{t('apply')}</Button>
        </div>
      </form>
      <p className="text-text-muted text-sm">
        {t.rich('period', {
          fromDay: formatDate(period.from),
          toDay: formatDate(period.to),
          from: (chunks) => <time dateTime={period.from}>{chunks}</time>,
          to: (chunks) => <time dateTime={period.to}>{chunks}</time>,
        })}
      </p>
      {data.view === 'jobs' ? (
        <JobsGrid entityId={entityId} params={params} page={data.page} segmentName={segmentName} />
      ) : (
        <TotalsGrid
          entityId={entityId}
          view={data.view}
          summary={data.summary}
          companies={companies}
          segmentName={segmentName}
        />
      )}
    </div>
  );
}

function Share({ bp }: { bp: number | null }) {
  const t = useTranslations('finance.jobCosts');
  return <>{marginShareText(bp) ?? t('none')}</>;
}

function JobsGrid({
  entityId,
  params,
  page,
  segmentName,
}: {
  entityId: number;
  params: JobCostParams;
  page: JobCostPageDto;
  segmentName: (segment: string | null) => string;
}) {
  const t = useTranslations('finance.jobCosts');
  const columns: DataGridColumn<JobCostRowDto>[] = [
    {
      id: 'order',
      header: t('columns.order'),
      primary: true,
      cell: (r) => (
        <Link
          href={jobCostHref(r.entityId, r.orderId)}
          className="text-accent-text hover:underline"
        >
          {r.soNo}
        </Link>
      ),
    },
    { id: 'project', header: t('columns.project'), cell: (r) => r.projectNo ?? t('none') },
    {
      id: 'customer',
      header: t('columns.customer'),
      cell: (r) => r.customerName ?? <span className="text-text-muted">{t('hidden')}</span>,
    },
    { id: 'segment', header: t('columns.segment'), cell: (r) => segmentName(r.segment) },
    {
      id: 'budget',
      header: t('columns.budget'),
      numeric: true,
      align: 'end',
      cell: (r) => (r.rollup.budget === null ? t('none') : formatRupees(r.rollup.budget)),
    },
    ...JOB_COST_TYPES.map((type): DataGridColumn<JobCostRowDto> => ({
      id: type,
      header: t(`columns.${type}`),
      numeric: true,
      align: 'end',
      cell: (r) => formatRupees(r.rollup.costs[type]),
    })),
    {
      id: 'cost',
      header: t('columns.cost'),
      numeric: true,
      align: 'end',
      cell: (r) => <span className="font-semibold">{formatRupees(r.rollup.totalCost)}</span>,
    },
    {
      id: 'revenue',
      header: t('columns.revenue'),
      numeric: true,
      align: 'end',
      cell: (r) => formatRupees(r.rollup.revenue),
    },
    {
      id: 'margin',
      header: t('columns.margin'),
      numeric: true,
      align: 'end',
      cell: (r) => <span className="font-semibold">{formatRupees(r.rollup.margin)}</span>,
    },
    {
      id: 'share',
      header: t('columns.share'),
      numeric: true,
      align: 'end',
      cell: (r) => <Share bp={r.rollup.marginShareBp} />,
    },
    {
      id: 'notes',
      header: t('columns.notes'),
      cell: (r) => <Flags noRevenue={r.rollup.noRevenue} incomplete={r.rollup.budgetIncomplete} />,
    },
  ];
  const first = params.cursor === undefined;
  return (
    <>
      {params.engineerId === undefined ? null : (
        <p className="text-sm">
          {params.engineerId === 'none' ? t('noEngineerJobs') : t('oneEngineer')}{' '}
          <Link
            href={jobCostsHref(entityId, { ...params, engineerId: undefined, cursor: undefined })}
            className="text-accent-text hover:underline"
          >
            {t('everyJob')}
          </Link>
        </p>
      )}
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={page.items}
        rowKey={(r) => r.orderId}
        empty={<EmptyState message={t('empty')} />}
      />
      {first && page.nextCursor === null ? null : (
        <div className="flex flex-wrap gap-2">
          {first ? null : (
            <Button asChild variant="secondary">
              <Link href={jobCostsHref(entityId, { ...params, cursor: undefined })}>
                {t('firstPage')}
              </Link>
            </Button>
          )}
          {page.nextCursor === null ? null : (
            <Button asChild variant="secondary">
              <Link href={jobCostsHref(entityId, { ...params, cursor: page.nextCursor })}>
                {t('nextPage')}
              </Link>
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function Flags({ noRevenue, incomplete }: { noRevenue: boolean; incomplete: boolean }) {
  const t = useTranslations('finance.jobCosts');
  if (!noRevenue && !incomplete) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {noRevenue ? <StatusBadge tone="neutral">{t('flags.noRevenue')}</StatusBadge> : null}
      {incomplete ? <StatusBadge tone="warning">{t('flags.budgetIncomplete')}</StatusBadge> : null}
    </span>
  );
}

function TotalsGrid({
  entityId,
  view,
  summary,
  companies,
  segmentName,
}: {
  entityId: number;
  view: Exclude<JobCostView, 'jobs'>;
  summary: JobCostSummaryDto;
  companies: Record<number, string>;
  segmentName: (segment: string | null) => string;
}) {
  const t = useTranslations('finance.jobCosts');
  const period = { from: summary.from, to: summary.to };
  const nameOf = (g: JobCostGroupDto): string =>
    view === 'company'
      ? (companies[Number(g.key)] ?? g.key)
      : view === 'segment'
        ? segmentName(g.key)
        : g.key === 'none'
          ? t('noEngineer')
          : (g.name ?? t('hidden'));
  /** The jobs behind a row, in the list. */
  const jobsOf = (g: JobCostGroupDto): Route =>
    view === 'company'
      ? jobCostsHref(Number(g.key), { view: 'jobs', ...period })
      : view === 'segment'
        ? jobCostsHref(entityId, { view: 'jobs', ...period, segment: g.key as Segment | 'none' })
        : jobCostsHref(entityId, { view: 'jobs', ...period, engineerId: g.key });
  const columns: DataGridColumn<JobCostGroupDto>[] = [
    {
      id: 'group',
      header: t(`views.${view}`),
      primary: true,
      cell: (g) => (
        <Link href={jobsOf(g)} className="text-accent-text hover:underline">
          {nameOf(g)}
        </Link>
      ),
    },
    {
      id: 'jobs',
      header: t('columns.jobs'),
      numeric: true,
      align: 'end',
      cell: (g) => formatCount(g.jobs),
    },
    {
      id: 'budget',
      header: t('columns.budget'),
      numeric: true,
      align: 'end',
      cell: (g) => formatRupees(g.budget),
    },
    {
      id: 'cost',
      header: t('columns.cost'),
      numeric: true,
      align: 'end',
      cell: (g) => formatRupees(g.totalCost),
    },
    {
      id: 'revenue',
      header: t('columns.revenue'),
      numeric: true,
      align: 'end',
      cell: (g) => formatRupees(g.revenue),
    },
    {
      id: 'margin',
      header: t('columns.margin'),
      numeric: true,
      align: 'end',
      cell: (g) => <span className="font-semibold">{formatRupees(g.margin)}</span>,
    },
    {
      id: 'share',
      header: t('columns.share'),
      numeric: true,
      align: 'end',
      cell: (g) => <Share bp={g.marginShareBp} />,
    },
    {
      id: 'noRevenueJobs',
      header: t('columns.noRevenueJobs'),
      numeric: true,
      align: 'end',
      cell: (g) => formatCount(g.noRevenueJobs),
    },
    {
      id: 'budgetIncompleteJobs',
      header: t('columns.budgetIncompleteJobs'),
      numeric: true,
      align: 'end',
      cell: (g) => formatCount(g.budgetIncompleteJobs),
    },
  ];
  return (
    <>
      {view === 'engineer' ? <p className="text-sm">{t('engineerNote')}</p> : null}
      <DataGrid
        caption={t('groupsCaption', { view: t(`views.${view}`) })}
        columns={columns}
        rows={summary.groups}
        rowKey={(g) => g.key}
        empty={<EmptyState message={t('empty')} />}
      />
      <section aria-labelledby="job-costs-totals" className="flex flex-col gap-2">
        <h2 id="job-costs-totals" className="text-h3">
          {t('totals')}
        </h2>
        <TotalTiles group={summary.total} />
      </section>
    </>
  );
}

/** A group's figures as tiles: jobs, cost, budget, revenue, margin and its share. */
export function TotalTiles({ group }: { group: JobCostGroupDto }) {
  const t = useTranslations('finance.jobCosts');
  const tiles: [string, string][] = [
    [t('tiles.jobs'), formatCount(group.jobs)],
    [t('tiles.cost'), formatRupees(group.totalCost)],
    [t('tiles.budget'), formatRupees(group.budget)],
    [t('tiles.revenue'), formatRupees(group.revenue)],
    [t('tiles.margin'), formatRupees(group.margin)],
    [t('tiles.share'), marginShareText(group.marginShareBp) ?? t('none')],
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {tiles.map(([label, value]) => (
        <div key={label} className="border-border bg-surface flex flex-col rounded-md border p-3">
          <dt className="text-text-muted text-sm">{label}</dt>
          <dd className="font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
