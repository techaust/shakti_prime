'use client';

import type { AgeingDto, AgeingKind, AgeingRowDto } from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  Field,
  Select,
  toast,
  type DataGridColumn,
} from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import type { SyntheticEvent } from 'react';
import { exportAgeing } from '../../actions/collections';
import { AGEING_BUCKETS, ageingCsv } from '../../screens/collections';
import { AGEING_KINDS } from '../../screens/contract-values';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/**
 * `/finance/ageing` (`finance.read`, docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04): one
 * company's payments still due today, per customer and dealer, by how long ago they fell due.
 * Every amount is the server's. Download file (`reports.export`) asks the server again through the
 * audited export and saves its answer as a CSV file.
 */
export function AgeingScreen({
  ageing,
  companies,
  canExport,
}: {
  ageing: AgeingDto;
  /** The companies the caller may choose between, by id. */
  companies: Record<number, string>;
  canExport: boolean;
}) {
  const t = useTranslations('collections.ageing');
  const router = useRouter();
  const download = useCommand(exportAgeing);
  const [b1, b2, b3] = ageing.bucketDays;
  const bucketHeadings = [
    t('bucket.first', { to: b1 }),
    t('bucket.middle', { from: b1 + 1, to: b2 }),
    t('bucket.middle', { from: b2 + 1, to: b3 }),
    t('bucket.beyond', { from: b3 }),
  ] as const;
  const kindOf = (dealer: boolean) => (dealer ? t('kindOf.dealer') : t('kindOf.customer'));

  function apply(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const company = formText(form, 'company') || String(ageing.entityId);
    const kind = formText(form, 'kind') || 'all';
    router.push(`/finance/ageing?company=${company}&kind=${kind}` as Route);
  }

  function save() {
    download.run({ entityId: ageing.entityId, kind: ageing.kind }, (answer) => {
      const csv = ageingCsv(answer, {
        customer: t('columns.customer'),
        kind: t('columns.kind'),
        buckets: bucketHeadings,
        total: t('columns.total'),
        kindOf,
        hidden: t('hidden'),
        totals: t('totals'),
      });
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = t('fileName', { date: formatDate(answer.asOf) });
      link.click();
      URL.revokeObjectURL(url);
      toast.success(t('downloaded'));
    });
  }

  const columns: DataGridColumn<AgeingRowDto>[] = [
    {
      id: 'customer',
      header: t('columns.customer'),
      primary: true,
      cell: (r) => r.name ?? <span className="text-text-muted">{t('hidden')}</span>,
    },
    { id: 'kind', header: t('columns.kind'), cell: (r) => kindOf(r.dealer) },
    ...AGEING_BUCKETS.map(
      (bucket, i): DataGridColumn<AgeingRowDto> => ({
        id: bucket,
        header: bucketHeadings[i],
        numeric: true,
        cell: (r) => formatRupees(r.amounts[bucket]),
      }),
    ),
    {
      id: 'total',
      header: t('columns.total'),
      numeric: true,
      cell: (r) => <span className="font-semibold">{formatRupees(r.amounts.total)}</span>,
    },
  ];
  const ids = Object.keys(companies).map(Number);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <form onSubmit={apply} className="flex flex-col gap-3" aria-label={t('filters')}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ids.length > 1 ? (
            <Field id="ageing-company" label={t('company')}>
              <Select name="company" defaultValue={String(ageing.entityId)}>
                {ids.map((id) => (
                  <option key={id} value={id}>
                    {companies[id]}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field id="ageing-kind" label={t('kind')}>
            <Select name="kind" defaultValue={ageing.kind}>
              {AGEING_KINDS.map((kind: AgeingKind) => (
                <option key={kind} value={kind}>
                  {t(`kinds.${kind}`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{t('apply')}</Button>
          {canExport ? (
            <Button
              type="button"
              variant="secondary"
              pending={download.pending}
              disabled={ageing.rows.length === 0}
              onClick={save}
            >
              {t('download')}
            </Button>
          ) : null}
        </div>
      </form>
      <FailureMessage failure={download.failure} />
      <p className="text-text-muted text-sm">{t('asOf', { date: formatDate(ageing.asOf) })}</p>
      {ageing.truncated ? (
        <p role="status" className="text-text-muted text-sm">
          {t('truncated', { count: formatCount(ageing.rows.length) })}
        </p>
      ) : null}
      <DataGrid
        caption={t('caption')}
        columns={columns}
        rows={ageing.rows}
        rowKey={(r) => r.accountId}
        empty={<EmptyState message={t('empty')} />}
      />
      {ageing.rows.length === 0 ? null : (
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-5" aria-label={t('totals')}>
          {[...bucketHeadings, t('columns.total')].map((heading, i) => {
            const key = i < AGEING_BUCKETS.length ? AGEING_BUCKETS[i] : 'total';
            return (
              <div key={heading} className="flex flex-col">
                <dt className="text-text-muted text-sm">{heading}</dt>
                <dd className="font-semibold tabular-nums">
                  {formatRupees(ageing.totals[key ?? 'total'])}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}
