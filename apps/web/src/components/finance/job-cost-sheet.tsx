'use client';

import type { JobCostEntryDto, JobCostSheetDto, JobRevenueVoucherDto } from '@shakti/contracts';
import { DataGrid, EmptyState, StatusBadge, type DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { Route } from 'next';
import { JOB_COST_SHEET_ENTRIES_MAX } from '../../screens/contract-values';
import { formatDate, formatRupees } from '../../screens/format';
import { entrySourceKey } from '../../screens/job-costs';
import { JobCostByType, JobFigures } from './job-figures';

/**
 * `/finance/job-costs/[orderId]` (FN6, docs/03-roadmap-appendix/phase5.md §8.2): one job's
 * figures, its cost by kind, its budget with the day it was taken, every cost entry with where it
 * came from (as far as the viewer reads the source), the projects and the engineers who visited,
 * and the Tally sales invoices and credit notes its revenue is read from. Every figure is the
 * server's.
 */
export function JobCostSheet({ sheet }: { sheet: JobCostSheetDto }) {
  const t = useTranslations('finance.jobCosts');
  const r = sheet.rollup;

  function sourceOf(entry: JobCostEntryDto): string {
    const key = entrySourceKey(entry);
    if (key === 'dispatch') {
      return entry.dispatchNo === null
        ? t('sources.dispatchUnknown')
        : t('sources.dispatch', { number: entry.dispatchNo });
    }
    if (key === 'warrantyReplacement' || key === 'warrantyCredit') {
      return entry.warrantyClaimNo === null
        ? t(`sources.${key}Unknown`)
        : t(`sources.${key}`, { claim: entry.warrantyClaimNo });
    }
    return t(`sources.${key}`);
  }

  const entryColumns: DataGridColumn<JobCostEntryDto>[] = [
    {
      id: 'day',
      header: t('sheet.entries.columns.day'),
      cell: (e) => <time dateTime={e.incurredOn}>{formatDate(e.incurredOn)}</time>,
    },
    {
      id: 'type',
      header: t('sheet.entries.columns.type'),
      cell: (e) => t(`types.${e.type}`),
    },
    {
      id: 'source',
      header: t('sheet.entries.columns.source'),
      primary: true,
      cell: (e) => sourceOf(e),
    },
    {
      id: 'note',
      header: t('sheet.entries.columns.note'),
      cell: (e) => e.chargeNote ?? '',
    },
    {
      id: 'amount',
      header: t('sheet.entries.columns.amount'),
      numeric: true,
      align: 'end',
      cell: (e) => formatRupees(e.amount),
    },
  ];
  const voucherColumns: DataGridColumn<JobRevenueVoucherDto>[] = [
    {
      id: 'number',
      header: t('sheet.revenue.columns.number'),
      primary: true,
      cell: (v) => v.voucherNo,
    },
    {
      id: 'day',
      header: t('sheet.revenue.columns.day'),
      cell: (v) => <time dateTime={v.voucherDate}>{formatDate(v.voucherDate)}</time>,
    },
    {
      id: 'kind',
      header: t('sheet.revenue.columns.kind'),
      cell: (v) => t(`sheet.revenue.kinds.${v.kind}`),
    },
    {
      id: 'taxable',
      header: t('sheet.revenue.columns.taxable'),
      numeric: true,
      align: 'end',
      cell: (v) =>
        v.kind === 'credit_note'
          ? formatRupees(`-${v.taxableValue}`)
          : formatRupees(v.taxableValue),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <section aria-labelledby="job-figures" className="flex flex-col gap-3">
        <h2 id="job-figures" className="text-h2">
          {t('sheet.figures')}
        </h2>
        <JobFigures rollup={r} />
        {r.noRevenue || r.budgetIncomplete ? (
          <p className="flex flex-wrap gap-1">
            {r.noRevenue ? <StatusBadge tone="neutral">{t('flags.noRevenue')}</StatusBadge> : null}
            {r.budgetIncomplete ? (
              <StatusBadge tone="warning">{t('flags.budgetIncomplete')}</StatusBadge>
            ) : null}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="job-by-type" className="flex flex-col gap-3">
        <h2 id="job-by-type" className="text-h2">
          {t('sheet.byType')}
        </h2>
        <JobCostByType costs={r.costs} />
      </section>

      <section aria-labelledby="job-budget" className="flex flex-col gap-2">
        <h2 id="job-budget" className="text-h2">
          {t('sheet.budget.title')}
        </h2>
        {sheet.budget === null ? (
          <p className="text-sm">{t('sheet.budget.none')}</p>
        ) : (
          <>
            <p className="font-semibold tabular-nums">{formatRupees(sheet.budget.amount)}</p>
            <p className="text-text-muted text-sm">
              {t.rich('sheet.budget.taken', {
                day: formatDate(sheet.budget.takenAt),
                time: (chunks) => <time dateTime={sheet.budget?.takenAt}>{chunks}</time>,
              })}
            </p>
            {sheet.budget.uncostedItems > 0 ? (
              <p className="text-sm">{t('sheet.budget.incomplete')}</p>
            ) : null}
          </>
        )}
      </section>

      <section aria-labelledby="job-entries" className="flex flex-col gap-3">
        <h2 id="job-entries" className="text-h2">
          {t('sheet.entries.title')}
        </h2>
        {sheet.entriesCut ? (
          <p className="text-sm">
            {t('sheet.entries.cut', { count: JOB_COST_SHEET_ENTRIES_MAX })}
          </p>
        ) : null}
        <DataGrid
          caption={t('sheet.entries.caption')}
          columns={entryColumns}
          rows={sheet.entries}
          rowKey={(e) => e.id}
          empty={<EmptyState message={t('sheet.entries.empty')} />}
        />
      </section>

      <section aria-labelledby="job-revenue" className="flex flex-col gap-3">
        <h2 id="job-revenue" className="text-h2">
          {t('sheet.revenue.title')}
        </h2>
        <p className="text-text-muted text-sm">{t('sheet.revenue.intro')}</p>
        <DataGrid
          caption={t('sheet.revenue.caption')}
          columns={voucherColumns}
          rows={sheet.vouchers}
          rowKey={(v) => v.id}
          empty={<EmptyState message={t('sheet.revenue.empty')} />}
        />
      </section>

      <div className="grid gap-8 md:grid-cols-2">
        <section aria-labelledby="job-projects" className="flex flex-col gap-2">
          <h2 id="job-projects" className="text-h2">
            {t('sheet.projects')}
          </h2>
          {sheet.projects.length === 0 ? (
            <p className="text-sm">{t('sheet.noProjects')}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {sheet.projects.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/projects/${String(sheet.entityId)}/${p.id}?tab=costs` as Route}
                    className="text-accent-text hover:underline"
                  >
                    {p.projectNo}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="job-engineers" className="flex flex-col gap-2">
          <h2 id="job-engineers" className="text-h2">
            {t('sheet.engineers')}
          </h2>
          {sheet.engineers.length === 0 ? (
            <p className="text-sm">{t('sheet.noEngineers')}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {sheet.engineers.map((e) => (
                <li key={e.id}>{e.name ?? t('hidden')}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
