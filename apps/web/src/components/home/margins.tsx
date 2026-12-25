import type { JobCostGroupDto, JobCostSummaryDto, MarginsOverviewDto } from '@shakti/contracts';
import { Button, CardList } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import type { HomeReach } from '../../screens/home-waiting';
import { marginShareText } from '../../screens/job-costs';
import { varianceHref } from '../../screens/margins';
import { HomeBlock, Stat } from './progress';
import { ScrollTable } from './scroll-table';

// RP1b's part of the Executive home (docs/runs/phase6/rp1b-margins.md points 3 and 4): margin on
// jobs by company and business line, and the projects' material against budget, this financial
// year so far. Every figure is FN6's `readJobCostSummary` as the server answered it under the
// viewer's own grants; a margin's share is only written in the screen's form. It is "Margin on
// jobs", never profit and loss: the companies' overheads are in Tally, not here.

type Words = Awaited<ReturnType<typeof getTranslations<'home.margins'>>>;

const number = 'px-3 py-2 text-right tabular-nums';

/** FN6's flags of a group, as one line: the jobs without revenue, and those with a budget short. */
function notes(g: JobCostGroupDto, t: Words): string {
  return [
    ...(g.noRevenueJobs > g.creditedJobs
      ? [t('noRevenueJobs', { count: g.noRevenueJobs - g.creditedJobs })]
      : []),
    ...(g.creditedJobs > 0 ? [t('creditedJobs', { count: g.creditedJobs })] : []),
    ...(g.budgetIncompleteJobs > 0
      ? [t('budgetIncompleteJobs', { count: g.budgetIncompleteJobs })]
      : []),
  ].join('; ');
}

/** A table of groups with FN6's total under them: the business lines, or the companies. */
function MarginTable({
  caption,
  first,
  rows,
  total,
  t,
}: {
  caption: string;
  first: string;
  rows: { key: string; name: string; group: JobCostGroupDto }[];
  total: { name: string; group: JobCostGroupDto };
  t: Words;
}) {
  const line = (name: string, g: JobCostGroupDto, strong: boolean) => (
    <>
      <th scope="row" className={`px-3 py-2 text-left ${strong ? 'font-semibold' : 'font-medium'}`}>
        {name}
      </th>
      <td className={number}>{formatCount(g.jobs)}</td>
      <td className={number}>{formatRupees(g.revenue)}</td>
      <td className={number}>{formatRupees(g.totalCost)}</td>
      <td className={number}>{formatRupees(g.margin)}</td>
      <td className={number}>{marginShareText(g.marginShareBp) ?? '–'}</td>
      <td className="text-text-muted px-3 py-2">{notes(g, t)}</td>
    </>
  );
  const card = (key: string, name: string, g: JobCostGroupDto) => ({
    key,
    title: name,
    fields: [
      { id: 'jobs', label: t('jobs'), value: formatCount(g.jobs), numeric: true },
      { id: 'revenue', label: t('revenue'), value: formatRupees(g.revenue), numeric: true },
      { id: 'cost', label: t('cost'), value: formatRupees(g.totalCost), numeric: true },
      { id: 'margin', label: t('margin'), value: formatRupees(g.margin), numeric: true },
      {
        id: 'share',
        label: t('share'),
        value: marginShareText(g.marginShareBp) ?? '–',
        numeric: true,
      },
      ...(notes(g, t) === '' ? [] : [{ id: 'notes', label: t('notes'), value: notes(g, t) }]),
    ],
  });
  return (
    <>
      {/* A card per line on a phone, the total last (docs/08-design-system.md §5). */}
      <CardList
        label={caption}
        items={[
          ...rows.map((r) => card(r.key, r.name, r.group)),
          card('total', total.name, total.group),
        ]}
      />
      <ScrollTable label={caption} className="hidden md:block">
        <table className="w-full min-w-2xl text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-surface-2 text-text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {first}
              </th>
              {(['jobs', 'revenue', 'cost', 'margin', 'share'] as const).map((key) => (
                <th key={key} scope="col" className={`${number} font-medium`}>
                  {t(key)}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('notes')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-border border-t">
                {line(r.name, r.group, false)}
              </tr>
            ))}
            <tr className="border-border bg-surface-2 border-t">
              {line(total.name, total.group, true)}
            </tr>
          </tbody>
        </table>
      </ScrollTable>
    </>
  );
}

/**
 * Margin on jobs this financial year (RP1b point 3): the group by company where the viewer reads
 * every company, then each company by business line; and project budgets (point 4): each company's
 * material budget, material used and the difference, with the jobs whose budget is incomplete and
 * a way to the job-cost variance for the same company and period.
 */
export async function MarginsBlock({
  margins,
  companies,
  reach,
}: {
  margins: MarginsOverviewDto;
  companies: Record<number, string>;
  reach: HomeReach;
}) {
  // The report asks for the job costs' own grants beside those of the reports.
  const opensVariance = (entityId: number) =>
    reach.opens(entityId, 'reports') && reach.opens(entityId, 'finance-job-costs');
  const t = await getTranslations('home.margins');
  const segments = await getTranslations('home.executive.segments');
  const many = margins.companies.length > 1;
  const segmentName = (key: string) =>
    key === 'none' ? t('noSegment') : segments(key as 'farmer_pumps');
  const companyName = (summary: JobCostSummaryDto) =>
    companies[summary.entityId ?? 0] ?? String(summary.entityId);
  const jobs = margins.companies.reduce((n, c) => n + c.total.jobs, 0);
  return (
    <>
      <HomeBlock id="home-executive-margins" title={t('heading')}>
        <p className="text-text-muted text-sm">{t('intro')}</p>
        <p className="text-sm">
          {t.rich('period', {
            fromDay: formatDate(margins.from),
            toDay: formatDate(margins.to),
            from: (chunks) => <time dateTime={margins.from}>{chunks}</time>,
            to: (chunks) => <time dateTime={margins.to}>{chunks}</time>,
          })}
        </p>
        {jobs === 0 && (margins.group === null || margins.group.total.jobs === 0) ? (
          <p className="text-text-muted">{t('empty')}</p>
        ) : (
          <>
            {margins.group === null ? null : (
              <MarginTable
                caption={t('groupCaption')}
                first={t('company')}
                rows={margins.group.groups.map((g) => ({
                  key: g.key,
                  name: companies[Number(g.key)] ?? g.key,
                  group: g,
                }))}
                total={{ name: t('group'), group: margins.group.total }}
                t={t}
              />
            )}
            {margins.companies.map((summary) => (
              <div key={summary.entityId} className="flex flex-col gap-2">
                {many ? <h3 className="font-semibold">{companyName(summary)}</h3> : null}
                <MarginTable
                  caption={many ? `${t('caption')}, ${companyName(summary)}` : t('caption')}
                  first={t('line')}
                  rows={summary.groups.map((g) => ({
                    key: g.key,
                    name: segmentName(g.key),
                    group: g,
                  }))}
                  total={{ name: t('allLines'), group: summary.total }}
                  t={t}
                />
              </div>
            ))}
          </>
        )}
      </HomeBlock>
      <HomeBlock id="home-executive-projects" title={t('projectsHeading')}>
        {margins.companies.map((summary) => (
          <div key={summary.entityId} className="@container flex flex-col gap-2">
            {summary.total.jobs === 0 ? (
              <>
                {many ? <h3 className="font-semibold">{companyName(summary)}</h3> : null}
                {/* No job yet: no tiles of ₹0.00 claiming every budget is full. */}
                <p className="text-text-muted">{t('empty')}</p>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {many ? <h3 className="font-semibold">{companyName(summary)}</h3> : <span />}
                  {opensVariance(summary.entityId ?? 0) ? (
                    <Button asChild variant="secondary">
                      <Link
                        href={varianceHref(summary.entityId ?? 0, {
                          from: margins.from,
                          to: margins.to,
                        })}
                      >
                        {t('openJobCosts')}
                      </Link>
                    </Button>
                  ) : null}
                </div>
                <dl className="grid grid-cols-1 gap-3 @min-[28rem]:grid-cols-3">
                  <Stat label={t('budget')} value={formatRupees(summary.total.budget)} />
                  <Stat
                    label={t('material')}
                    value={formatRupees(summary.total.budgetedMaterial)}
                  />
                  <Stat
                    label={t('variance')}
                    value={formatRupees(summary.total.variance)}
                    hint={t('incomplete', { count: summary.total.budgetIncompleteJobs })}
                  />
                </dl>
              </>
            )}
          </div>
        ))}
      </HomeBlock>
    </>
  );
}
