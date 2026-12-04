'use client';

import type { JobCostVarianceDto } from '@shakti/contracts';
import { Button, DataGrid, DateInput, EmptyState, Field, Select } from '@shakti/ui';
import type { DataGridColumn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { JOB_COST_VARIANCE_VIEWS } from '../../screens/contract-values';
import { formatCount } from '../../screens/format';
import { jobCostHref } from '../../screens/job-costs';
import { varianceHref, varianceTable, varianceTotals } from '../../screens/margins';
import { periodProblem, REPORT_SEGMENTS, type ReportCell } from '../../screens/reports';
import { formText } from '../screens/form-data';
import { shown } from './report-screen';
import { useVarianceWords } from './use-variance-words';

interface Row {
  key: string;
  cells: ReportCell[];
}

/**
 * Job costs against budget (`/reports/job-cost-variance`, RP1b point 5): the company, the period,
 * what to show (each job, or totals by business line or by engineer) and with each job a business
 * line; then the table, each job's order opening FN6's job sheet, and the totals of every job of
 * the period as FN6 adds them up. Every figure is the server's; the page reads again for new
 * filters.
 */
export function JobCostVarianceScreen({
  report,
  companies,
}: {
  report: JobCostVarianceDto;
  /** The companies the caller may choose between, by id. */
  companies: Record<number, string>;
}) {
  const t = useTranslations('reports');
  const words = useVarianceWords();
  const router = useRouter();
  const [from, setFrom] = useState<string | undefined>(report.from);
  const [to, setTo] = useState<string | undefined>(report.to);
  const [view, setView] = useState(report.view);
  const [problem, setProblem] = useState<'from' | 'to' | 'backwards' | 'tooLong'>();
  const table = varianceTable(report, words);
  const ids = Object.keys(companies).map(Number);

  function apply(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (from === undefined || to === undefined) {
      setProblem(from === undefined ? 'from' : 'to');
      return;
    }
    const wrong = periodProblem(from, to);
    if (wrong !== undefined) {
      setProblem(wrong);
      return;
    }
    setProblem(undefined);
    const form = new FormData(e.currentTarget);
    const company = Number(formText(form, 'company') || report.entityId);
    const segment = formText(form, 'segment');
    router.push(
      varianceHref(company, {
        from,
        to,
        view,
        ...(view === 'job' && segment !== '' ? { segment } : {}),
      }),
    );
  }

  const columns: DataGridColumn<Row>[] = table.columns.map((column, i) => ({
    id: column.id,
    header: column.heading,
    primary: i === 0,
    numeric: column.numeric,
    cell: (row) => {
      const value = shown(row.cells[i] ?? { kind: 'text', value: '' });
      // Each job's order opens its job sheet (FN6).
      return report.view === 'job' && i === 0 ? (
        <Link
          className="text-accent-text hover:underline"
          href={jobCostHref(report.entityId, row.key)}
        >
          {value}
        </Link>
      ) : (
        value
      );
    },
  }));
  const periodError =
    problem === 'backwards'
      ? t('periodBackwards')
      : problem === 'tooLong'
        ? t('periodTooLong')
        : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <form
        onSubmit={apply}
        className="flex flex-col gap-3"
        aria-label={t('jobCostVariance.filters')}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ids.length > 1 ? (
            <Field id="variance-company" label={t('company')}>
              <Select name="company" defaultValue={String(report.entityId)}>
                {ids.map((id) => (
                  <option key={id} value={id}>
                    {companies[id]}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field
            id="variance-from"
            label={t('from')}
            error={problem === 'from' ? t('dateMissing') : undefined}
          >
            <DateInput
              defaultValue={report.from}
              invalid={problem === 'from'}
              onValueChange={(iso) => {
                setFrom(iso);
              }}
            />
          </Field>
          <Field
            id="variance-to"
            label={t('to')}
            error={problem === 'to' ? t('dateMissing') : periodError}
          >
            <DateInput
              defaultValue={report.to}
              invalid={problem !== undefined && problem !== 'from'}
              onValueChange={(iso) => {
                setTo(iso);
              }}
            />
          </Field>
          <Field id="variance-view" label={t('jobCostVariance.view')}>
            <Select
              name="view"
              value={view}
              onChange={(e) => {
                const next = JOB_COST_VARIANCE_VIEWS.find((v) => v === e.target.value);
                if (next !== undefined) setView(next);
              }}
            >
              {JOB_COST_VARIANCE_VIEWS.map((v) => (
                <option key={v} value={v}>
                  {t(`jobCostVariance.views.${v}`)}
                </option>
              ))}
            </Select>
          </Field>
          {view === 'job' ? (
            <Field id="variance-segment" label={t('segment')}>
              <Select name="segment" defaultValue={report.segment ?? ''}>
                <option value="">{t('jobCostVariance.allSegments')}</option>
                {REPORT_SEGMENTS.map((segment) => (
                  <option key={segment} value={segment}>
                    {t(`segments.${segment}`)}
                  </option>
                ))}
                <option value="none">{t('jobCostVariance.noSegment')}</option>
              </Select>
            </Field>
          ) : null}
        </div>
        <div>
          <Button type="submit">{t('apply')}</Button>
        </div>
      </form>
      <p className="text-text-muted text-sm">{t('jobCostVariance.revenueNote')}</p>
      {report.view === 'engineer' ? (
        <p role="note" className="text-text-muted text-sm">
          {t('jobCostVariance.engineerNote')}
        </p>
      ) : null}
      {report.truncated ? (
        <p role="status" className="text-text-muted text-sm">
          {t('truncated', { count: formatCount(table.rows.length) })}
        </p>
      ) : null}
      <DataGrid
        caption={t(`jobCostVariance.caption.${report.view}`)}
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.key}
        empty={<EmptyState message={t('empty')} />}
      />
      {report.totals.jobs === 0 ? null : (
        // A stable name and test id, so a picture can mask the totals' figures, which grow as
        // orders are confirmed.
        <section
          aria-labelledby="variance-totals"
          data-testid="variance-totals"
          className="flex flex-col gap-2"
        >
          <h2 id="variance-totals" className="text-h3">
            {t('jobCostVariance.totalsTitle')}
          </h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {varianceTotals(report, words).map((figure) => (
              <div
                key={figure.id}
                className="bg-surface border-border flex flex-col gap-1 rounded-lg border p-4"
              >
                <dt className="text-text-muted text-sm">{figure.heading}</dt>
                <dd className="text-h3 tabular-nums">{shown(figure.cell) || '–'}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
