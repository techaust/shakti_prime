'use client';

import { Button, DataGrid, DateInput, EmptyState, Field, Select } from '@shakti/ui';
import type { DataGridColumn } from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { formatCount, formatRupees } from '../../screens/format';
import {
  hasSegment,
  periodProblem,
  REPORT_SEGMENTS,
  reportGroups,
  reportTable,
  type PeriodReportDto,
  type PeriodReportKey,
  type ReportCell,
  type ReportTable,
} from '../../screens/reports';
import { formText } from '../screens/form-data';
import { useReportWords } from './use-report-words';

type PeriodReport = PeriodReportDto;

/** A cell as the page shows it: counts and amounts grouped in the Indian way, none as a dash. */
export function shown(cell: ReportCell): string {
  switch (cell.kind) {
    case 'text':
      return cell.value;
    case 'count':
      return formatCount(cell.value);
    case 'money':
      return formatRupees(cell.value);
    case 'decimal':
      return cell.value === null ? '–' : cell.value.toLocaleString('en-IN');
  }
}

/** A table's columns as the grid shows them, the first naming the row. */
function gridColumns(table: ReportTable): DataGridColumn<{ key: string; cells: ReportCell[] }>[] {
  return table.columns.map((column, i) => ({
    id: column.id,
    header: column.heading,
    primary: i === 0,
    numeric: column.numeric,
    cell: (row) => shown(row.cells[i] ?? { kind: 'text', value: '' }),
  }));
}

/**
 * One report of the library (`/reports/<report>`, RP1a): the company, the period and, where the
 * report offers them, the grouping and the business line, then the report's table with its
 * totals, and project cycle's subsidy gates (J4) as a second table under it. Every figure is the
 * server's; the page reads again for new filters.
 */
export function ReportScreen({
  report,
  companies,
}: {
  report: PeriodReport;
  /** The companies the caller may choose between, by id. */
  companies: Record<number, string>;
}) {
  const t = useTranslations('reports');
  const words = useReportWords();
  const router = useRouter();
  const key: PeriodReportKey = report.report;
  const [from, setFrom] = useState<string | undefined>(report.from);
  const [to, setTo] = useState<string | undefined>(report.to);
  const [problem, setProblem] = useState<'from' | 'to' | 'backwards' | 'tooLong'>();
  const groups = reportGroups(key);
  const table = reportTable(report, words);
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
    const query = new URLSearchParams({
      company: formText(form, 'company') || String(report.entityId),
      from,
      to,
    });
    const group = formText(form, 'group');
    if (group !== '') query.set('group', group);
    const segment = formText(form, 'segment');
    if (segment !== '') query.set('segment', segment);
    router.push(`/reports/${key}?${query.toString()}` as Route);
  }

  const columns = gridColumns(table);
  const periodError =
    problem === 'backwards'
      ? t('periodBackwards')
      : problem === 'tooLong'
        ? t('periodTooLong')
        : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <form onSubmit={apply} className="flex flex-col gap-3" aria-label={t('filters')}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ids.length > 1 ? (
            <Field id="report-company" label={t('company')}>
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
            id="report-from"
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
            id="report-to"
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
          {groups.length > 0 && 'groupBy' in report ? (
            <Field id="report-group" label={t('groupBy')}>
              <Select name="group" defaultValue={report.groupBy}>
                {groups.map((group) => (
                  <option key={group} value={group}>
                    {t(`groups.${group}`)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          {hasSegment(key) && 'segment' in report ? (
            <Field id="report-segment" label={t('segment')}>
              <Select name="segment" defaultValue={report.segment ?? ''}>
                <option value="">{t('allSegments')}</option>
                {REPORT_SEGMENTS.map((segment) => (
                  <option key={segment} value={segment}>
                    {t(`segments.${segment}`)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>
        <div>
          <Button type="submit">{t('apply')}</Button>
        </div>
      </form>
      {report.report === 'project_cycle' ? (
        <p className="text-text-muted text-sm">
          {t('projectsStarted', { count: formatCount(report.projects) })}
        </p>
      ) : null}
      {report.report === 'quote_to_order' && report.withoutSentTime > 0 ? (
        <p className="text-text-muted text-sm">
          {t('quotesWithoutSentTime', {
            count: report.withoutSentTime,
            shown: formatCount(report.withoutSentTime),
          })}
        </p>
      ) : null}
      {report.truncated ? (
        <p role="status" className="text-text-muted text-sm">
          {t('truncated', { count: formatCount(report.rows.length) })}
        </p>
      ) : null}
      <DataGrid
        caption={t(`caption.${key}`)}
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.key}
        empty={<EmptyState message={t('empty')} />}
      />
      {table.totals === null || table.rows.length === 0 ? null : (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {table.columns.slice(1).map((column, i) => {
            const cell = table.totals?.[i + 1];
            if (cell === undefined || (cell.kind === 'text' && cell.value === '')) return null;
            return (
              <div
                key={column.id}
                className="bg-surface border-border flex flex-col gap-1 rounded-lg border p-4"
              >
                <dt className="text-text-muted text-sm">
                  {t('totalOf', { column: column.heading })}
                </dt>
                <dd className="text-h3 tabular-nums">{shown(cell)}</dd>
              </div>
            );
          })}
        </dl>
      )}
      {table.second === undefined ? null : (
        <DataGrid
          caption={t('caption.subsidyGates')}
          columns={gridColumns(table.second)}
          rows={table.second.rows}
          rowKey={(row) => row.key}
          empty={<EmptyState message={t('empty')} />}
        />
      )}
    </div>
  );
}
