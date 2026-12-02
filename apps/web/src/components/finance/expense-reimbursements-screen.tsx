'use client';

import type { ExpenseReimbursementDto, ExpenseReimbursementPreviewDto } from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  Field,
  Select,
  toast,
  type DataGridColumn,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SyntheticEvent } from 'react';
import { exportExpenseReimbursement } from '../../actions/expense-approval';
import {
  expenseClaimHref,
  expenseClaimsHref,
  monthOfDay,
  reimbursementCsv,
  reimbursementsHref,
} from '../../screens/expense-approval';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import { monthKey, monthParts } from '../../screens/stock-valuation';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

const PayMonthDialog = dynamic(() => import('./expense-dialogs').then((m) => m.PayMonthDialog));

/**
 * `/finance/expenses/reimbursements` (FN5, docs/03-roadmap-appendix/phase5.md §8.1, PRD FIN-07):
 * a company's monthly payments of its approved expense claims, newest first, each with its file;
 * and paying a month that is over: its approved claims not yet paid and their total, then a
 * confirmation. Every figure is the server's; the file is made here from the audited export.
 */
export function ExpenseReimbursementsScreen({
  entityId,
  companies,
  runs,
  months,
  preview,
}: {
  entityId: number;
  /** The companies the caller may choose between, by id. */
  companies: Record<number, string>;
  runs: readonly ExpenseReimbursementDto[];
  /** The months over in India that may be paid, the last one first. */
  months: readonly string[];
  /** The month chosen to pay, as the server reads it. */
  preview: ExpenseReimbursementPreviewDto | undefined;
}) {
  const t = useTranslations('finance.expenses.payments');
  const names = useTranslations('stockValuation');
  const categories = useTranslations('finance.expenses.categories');
  const router = useRouter();
  const download = useCommand(exportExpenseReimbursement);
  const [paying, setPaying] = useState<{ returnFocusTo: ReturnFocusTo } | undefined>();
  const payButton = useRef<HTMLButtonElement>(null);
  const ids = Object.keys(companies).map(Number);
  const monthName = (month: string) =>
    names('monthLabel', {
      month: names(`months.${monthKey(month)}`),
      year: monthParts(month).year,
    });

  function choose(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const company = Number(formText(form, 'company') || String(entityId));
    router.push(reimbursementsHref(company, formText(form, 'month') || undefined));
  }

  function save(run: ExpenseReimbursementDto) {
    download.run({ id: run.id, entityId: run.entityId }, (file) => {
      const csv = reimbursementCsv(file, {
        person: t('file.person'),
        company: t('file.company'),
        submitted: t('file.submitted'),
        approved: t('file.approved'),
        total: t('file.total'),
        categories: t('file.categories'),
        category: (key) => categories(key),
      });
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = t('fileName', { month: monthOfDay(run.monthEnd) });
      link.click();
      URL.revokeObjectURL(url);
      toast.success(t('downloaded'));
    });
  }

  const columns: DataGridColumn<ExpenseReimbursementDto>[] = [
    {
      id: 'month',
      header: t('columns.month'),
      primary: true,
      cell: (r) => monthName(monthOfDay(r.monthEnd)),
    },
    {
      id: 'claims',
      header: t('columns.claims'),
      numeric: true,
      cell: (r) => formatCount(r.claimCount),
    },
    { id: 'total', header: t('columns.total'), numeric: true, cell: (r) => formatRupees(r.total) },
    { id: 'paid', header: t('columns.paid'), cell: (r) => formatDate(r.createdAt) },
    {
      id: 'file',
      header: <span className="sr-only">{t('columns.file')}</span>,
      align: 'end',
      cell: (r) => (
        <Button
          variant="ghost"
          size="sm"
          pending={download.pending}
          aria-label={t('downloadLabel', { month: monthName(monthOfDay(r.monthEnd)) })}
          onClick={() => {
            save(r);
          }}
        >
          {t('download')}
        </Button>
      ),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <form onSubmit={choose} className="flex flex-col gap-3" aria-label={t('choose')}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ids.length > 1 ? (
            <Field id="payments-company" label={t('company')}>
              <Select name="company" defaultValue={String(entityId)}>
                {ids.map((id) => (
                  <option key={id} value={id}>
                    {companies[id]}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field id="payments-month" label={t('month')}>
            <Select name="month" defaultValue={preview?.month ?? months[0]}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{t('show')}</Button>
          <Button asChild variant="secondary">
            <Link href={expenseClaimsHref(entityId, 'approved')}>{t('backToClaims')}</Link>
          </Button>
        </div>
      </form>

      {preview === undefined ? null : (
        <section className="flex flex-col gap-3" aria-labelledby="payments-month-heading">
          <h2 id="payments-month-heading" className="text-lg font-semibold">
            {t('monthHeading', { month: monthName(preview.month) })}
          </h2>
          {preview.paid ? (
            <p role="status">{t('alreadyPaid')}</p>
          ) : preview.claimCount === 0 ? (
            <EmptyState message={t('nothingToPay')} />
          ) : (
            <>
              <p>
                {t('toPay', {
                  count: formatCount(preview.claimCount),
                  claims: preview.claimCount,
                  total: formatRupees(preview.total),
                })}
              </p>
              <ul className="flex flex-col gap-1">
                {preview.claims.map((c) => (
                  <li key={c.id} className="flex flex-wrap justify-between gap-3">
                    <Link
                      href={expenseClaimHref(preview.entityId, c.id)}
                      className="text-accent-text hover:underline"
                    >
                      {t('claimLine', { person: c.person, date: formatDate(c.approvedAt) })}
                    </Link>
                    <span className="tabular-nums">{formatRupees(c.total)}</span>
                  </li>
                ))}
              </ul>
              {preview.claims.length < preview.claimCount ? (
                <p className="text-text-muted text-sm">
                  {t('moreClaims', {
                    count: formatCount(preview.claimCount - preview.claims.length),
                  })}
                </p>
              ) : null}
              <div>
                <Button
                  ref={payButton}
                  onClick={() => {
                    setPaying({ returnFocusTo: () => [payButton.current] });
                  }}
                >
                  {t('pay')}
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      <section className="flex flex-col gap-3" aria-labelledby="payments-runs">
        <h2 id="payments-runs" className="text-lg font-semibold">
          {t('runsHeading')}
        </h2>
        <FailureMessage failure={download.failure} />
        <DataGrid
          caption={t('caption')}
          columns={columns}
          rows={runs}
          rowKey={(r) => r.id}
          empty={<EmptyState message={t('noRuns')} />}
        />
      </section>

      {paying === undefined || preview === undefined ? null : (
        <PayMonthDialog
          preview={preview}
          monthName={monthName(preview.month)}
          returnFocusTo={paying.returnFocusTo}
          onClose={() => {
            setPaying(undefined);
          }}
          onDone={() => {
            setPaying(undefined);
            toast.success(t('paid', { month: monthName(preview.month) }));
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
