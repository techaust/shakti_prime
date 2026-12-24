import type { JobCostGroupDto, JobCostRowDto, JobCostsAgainstBudgetDto } from '@shakti/contracts';
import { BarChart } from '@shakti/ui/bar-chart';
import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { isOneOf } from '../../screens/customers';
import { formatCount, formatRupees } from '../../screens/format';
import { otherCosts, usedOfHundred } from '../../screens/job-budget';
import { marginShareText } from '../../screens/job-costs';
import { jobGroupsAnswer, jobsAnswer } from '../../screens/report-answers';
import { REPORT_SEGMENTS } from '../../screens/reports';
import { ReportAnswer, ReportNote, RestOfRows, rowsShown } from './report-parts';

/** The jobs a chart draws; the rest are in the table under it. */
const CHART_JOBS = 10;

const LINK = 'text-accent-text font-medium underline-offset-4 hover:underline';

/**
 * Job costs against budget (docs/runs/phase7/vs-insight.md point 7), for a reader of costs alone: the
 * jobs over budget first, by how much they used for each ₹100 of budget and with six figures each,
 * or the jobs added up by business line or engineer. A job's own page has every line of its costs. A
 * job without a full budget is neither over nor under; past the report's limit every count says of
 * how many jobs it is.
 */
export async function JobsReport({
  report,
  onlyOver,
  allRows,
  allRowsHref,
  allJobsHref,
}: {
  report: JobCostsAgainstBudgetDto;
  /** The tab of the jobs over budget, or every job. */
  onlyOver: boolean;
  allRows: boolean;
  allRowsHref: Route;
  /** The tab that lists every job. */
  allJobsHref: Route;
}) {
  const t = await getTranslations('reportPages');
  const { answer, budget } = report;
  if (budget === null) return <GroupsReport report={report} />;
  // The report puts the jobs over budget first.
  const rows = onlyOver ? answer.rows.slice(0, budget.over) : answer.rows;
  const nameOf = (job: JobCostRowDto) => job.customerName ?? t('jobs.nameHidden');
  const orderOf = (job: JobCostRowDto) => t('jobs.order', { number: job.soNo });
  const underOf = (job: JobCostRowDto) =>
    [
      orderOf(job),
      ...(job.projectNo === null ? [] : [t('jobs.project', { number: job.projectNo })]),
    ].join(', ');
  const isOver = new Set(answer.rows.slice(0, budget.over).map((job) => job.orderId));
  const overBy = ({ orderId, rollup }: JobCostRowDto) =>
    isOver.has(orderId) && rollup.variance !== null ? (
      <span className="font-semibold">{formatRupees(rollup.variance)}</span>
    ) : (
      <span className="text-text-muted">
        {t(rollup.budgetIncomplete ? 'jobs.noFullBudget' : 'jobs.withinBudget')}
      </span>
    );
  const margin = ({ rollup }: JobCostRowDto) =>
    rollup.noRevenue ? (
      <span className="text-text-muted">{t('jobs.afterInvoice')}</span>
    ) : (
      <>
        {formatRupees(rollup.margin)}
        <span className="text-text-muted text-body-dense block">
          {marginShareText(rollup.marginShareBp)}
        </span>
      </>
    );
  const figures = [
    ['budget', (job) => (job.rollup.budget === null ? '–' : formatRupees(job.rollup.budget))],
    ['material', (job) => formatRupees(job.rollup.costs.material)],
    ['over', overBy],
    ['other', (job) => formatRupees(otherCosts(job.rollup))],
    [
      'invoiced',
      (job) => (job.rollup.noRevenue ? t('jobs.notInvoiced') : formatRupees(job.rollup.revenue)),
    ],
    ['margin', margin],
  ] as const satisfies readonly (readonly [string, (job: JobCostRowDto) => ReactNode])[];
  const href = (job: JobCostRowDto) => `/finance/job-costs/${job.orderId}` as Route;
  const columns: PlainTableColumn<JobCostRowDto>[] = [
    {
      id: 'job',
      header: t('jobs.columns.job'),
      primary: true,
      cell: (job) => (
        <>
          <Link href={href(job)} className="font-semibold underline-offset-4 hover:underline">
            {nameOf(job)}
          </Link>
          <span className="text-text-muted text-body-dense block">{underOf(job)}</span>
        </>
      ),
    },
    ...figures.map(([id, cell]) => ({
      id,
      header: t(`jobs.columns.${id}`),
      align: 'end' as const,
      numeric: true,
      cell,
    })),
  ];
  const compared = rows
    .flatMap((job) => {
      const used = usedOfHundred(job.rollup);
      return used === null ? [] : [{ job, used }];
    })
    .sort((a, b) => b.used - a.used);
  const drawn = rowsShown(rows, allRows);
  const noneCompared = budget.withoutFullBudget === budget.jobs;
  return (
    <>
      <ReportAnswer answer={jobsAnswer(report)} />
      {compared.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <BarChart
            caption={t('chart.jobsTitle')}
            summary={t('chart.jobsSummary')}
            nameLabel={t('chart.job')}
            valueLabel={t('chart.used')}
            emptyText={t('chart.empty')}
            bars={compared.slice(0, CHART_JOBS).map(({ job, used }) => ({
              id: job.orderId,
              name: `${nameOf(job)}, ${job.soNo}`,
              value: used,
              text: t('chart.usedText', { n: formatCount(used) }),
            }))}
          />
          {compared.length <= CHART_JOBS ? null : (
            <ReportNote>
              {t('chart.jobsLeft', {
                n: compared.length - CHART_JOBS,
                shown: formatCount(compared.length - CHART_JOBS),
              })}
            </ReportNote>
          )}
        </div>
      )}
      {budget.jobs === 0 ? null : (
        <Section title={t(onlyOver ? 'jobs.overTitle' : 'jobs.allTitle')}>
          {rows.length === 0 ? (
            // With no full budget at all the sentence above says that nothing can be compared.
            noneCompared ? null : (
              <p className="text-text-muted">{t('jobs.noneOver')}</p>
            )
          ) : (
            <>
              {/* Six columns of money need the width; under it each job is a row that opens. */}
              <div className="@container">
                <div className="@max-3xl:hidden">
                  <PlainTable
                    caption={t(onlyOver ? 'jobs.overTitle' : 'jobs.allTitle')}
                    columns={columns}
                    rows={drawn}
                    rowKey={(job) => job.orderId}
                  />
                </div>
                <div className="@3xl:hidden">
                  <OpenRows
                    label={t(onlyOver ? 'jobs.overTitle' : 'jobs.allTitle')}
                    rows={drawn.map((job) => ({
                      id: job.orderId,
                      name: nameOf(job),
                      under: orderOf(job),
                      line: isOver.has(job.orderId)
                        ? t.rich('jobs.overOf', {
                            over: formatRupees(job.rollup.variance ?? '0.00'),
                            budget: formatRupees(job.rollup.budget ?? '0.00'),
                            b: (words) => <strong>{words}</strong>,
                          })
                        : overBy(job),
                      facts: [
                        ...(job.projectNo === null
                          ? []
                          : [
                              {
                                id: 'project',
                                label: t('jobs.columns.project'),
                                value: job.projectNo,
                              },
                            ]),
                        ...figures.map(([id, cell]) => ({
                          id,
                          label: t(`jobs.columns.${id}`),
                          value: cell(job),
                        })),
                      ],
                      foot: (
                        <Link
                          href={href(job)}
                          className={`${LINK} min-h-control-phone inline-flex items-center`}
                        >
                          {t('jobs.open')}
                        </Link>
                      ),
                    }))}
                  />
                </div>
              </div>
              <RestOfRows count={rows.length} all={allRows} href={allRowsHref} />
            </>
          )}
          {/* Under All jobs each of them says so in its row. */}
          {onlyOver && budget.withoutFullBudget > 0 ? (
            <p className="text-text-muted">
              {noneCompared
                ? null
                : `${t('jobs.noFull', {
                    n: budget.withoutFullBudget,
                    shown: formatCount(budget.withoutFullBudget),
                  })} `}
              <Link href={allJobsHref} className={LINK}>
                {t('jobs.seeAll')}
              </Link>
            </p>
          ) : null}
          {answer.truncated ? (
            <ReportNote>{t('jobs.firstOnly', { count: formatCount(budget.jobs) })}</ReportNote>
          ) : null}
          <ReportNote>{t('jobs.revenue')}</ReportNote>
        </Section>
      )}
    </>
  );
}

/** What a table of money shows where its columns do not fit: a name and a line, which open to it all. */
function OpenRows({
  label,
  rows,
}: {
  label: string;
  rows: readonly {
    id: string;
    name: ReactNode;
    under: ReactNode;
    line: ReactNode;
    facts: ComponentProps<typeof Facts>['items'];
    foot?: ReactNode;
  }[];
}) {
  return (
    <ul aria-label={label} className="divide-border border-border divide-y border-y">
      {rows.map(({ id, name, under, line, facts, foot }) => (
        <li key={id} className="py-1">
          <Fold
            title={
              <span className="flex flex-col">
                <span className="font-semibold">{name}</span>
                <span className="text-text-muted text-body-dense font-normal">{under}</span>
                <span className="text-body-dense font-normal">{line}</span>
              </span>
            }
          >
            <Facts items={facts} />
            {foot}
          </Fold>
        </li>
      ))}
    </ul>
  );
}

const GROUP_COLUMNS = [
  'jobs',
  'budget',
  'material',
  'against',
  'other',
  'invoiced',
  'margin',
] as const;

/** The jobs of the days added up by business line or by engineer, with every job as the last line. */
async function GroupsReport({ report: { answer } }: { report: JobCostsAgainstBudgetDto }) {
  const t = await getTranslations('reportPages');
  const names = await getTranslations('reports');
  const byEngineer = answer.view === 'engineer';
  const title = t(byEngineer ? 'jobs.engineerTitle' : 'jobs.segmentTitle');
  const nameOf = (group: JobCostGroupDto) =>
    byEngineer
      ? group.key === 'none'
        ? names('jobCostVariance.noEngineer')
        : (group.name ?? t('jobs.nameHidden'))
      : isOneOf(REPORT_SEGMENTS, group.key)
        ? names(`segments.${group.key}`)
        : names('jobCostVariance.noSegment');
  const FIGURES = {
    jobs: (g: JobCostGroupDto) => formatCount(g.jobs),
    budget: (g: JobCostGroupDto) => formatRupees(g.budget),
    material: (g: JobCostGroupDto) => formatRupees(g.costs.material),
    against: (g: JobCostGroupDto) => formatRupees(g.variance),
    other: (g: JobCostGroupDto) => formatRupees(otherCosts(g)),
    invoiced: (g: JobCostGroupDto) => formatRupees(g.revenue),
    margin: (g: JobCostGroupDto) => {
      const share = marginShareText(g.marginShareBp);
      return share === null ? formatRupees(g.margin) : `${formatRupees(g.margin)} (${share})`;
    },
  };
  if (answer.groups.length === 0) return <ReportAnswer answer={jobGroupsAnswer(answer)} />;
  return (
    <>
      <ReportAnswer answer={jobGroupsAnswer(answer)} />
      <Section title={title}>
        {/* Eight columns of money need more width than six; under it each line is a row that opens. */}
        <div className="@container">
          <div className="@max-4xl:hidden">
            <PlainTable
              caption={title}
              rows={answer.groups}
              rowKey={(group) => group.key}
              columns={[
                {
                  id: 'group',
                  header: t(byEngineer ? 'jobs.columns.engineer' : 'jobs.columns.segment'),
                  primary: true,
                  cell: (group) => <span className="font-semibold">{nameOf(group)}</span>,
                },
                ...GROUP_COLUMNS.map((id) => ({
                  id,
                  header: t(`jobs.columns.${id}`),
                  align: 'end' as const,
                  numeric: true,
                  cell: (group: JobCostGroupDto) => FIGURES[id](group),
                })),
              ]}
              foot={{
                label: t('jobs.totals'),
                values: Object.fromEntries(
                  GROUP_COLUMNS.map((id) => [id, FIGURES[id](answer.totals)]),
                ),
              }}
            />
          </div>
          <div className="@4xl:hidden">
            <OpenRows
              label={title}
              rows={[
                ...answer.groups.map((group) => ({ id: group.key, name: nameOf(group), group })),
                { id: 'every', name: t('jobs.totals'), group: answer.totals },
              ].map(({ id, name, group }) => ({
                id,
                name,
                under: t('jobs.count', { n: group.jobs, shown: formatCount(group.jobs) }),
                line: t('jobs.marginOf', { margin: FIGURES.margin(group) }),
                facts: GROUP_COLUMNS.map((column) => ({
                  id: column,
                  label: t(`jobs.columns.${column}`),
                  value: FIGURES[column](group),
                })),
              }))}
            />
          </div>
        </div>
        {byEngineer ? <ReportNote>{t('jobs.engineers')}</ReportNote> : null}
        <ReportNote>{t('jobs.revenue')}</ReportNote>
      </Section>
    </>
  );
}
