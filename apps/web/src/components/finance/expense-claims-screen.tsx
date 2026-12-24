'use client';

import type {
  ExpenseApprovalPageDto,
  ExpenseApprovalRowDto,
  ExpenseApprovalView,
} from '@shakti/contracts';
import {
  Button,
  DataGrid,
  EmptyState,
  Field,
  Select,
  StatusBadge,
  type DataGridColumn,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EXPENSE_APPROVAL_VIEWS } from '../../screens/contract-values';
import {
  EXPENSE_STATE_TONE,
  expenseClaimHref,
  expenseClaimsHref,
  reimbursementsHref,
} from '../../screens/expense-approval';
import { formatDate, formatRupees } from '../../screens/format';

/**
 * Finance › Expense claims (FN5, docs/03-roadmap-appendix/phase5.md §8.1): a company's claims past
 * their draft by view. "Waiting for me" holds the claims whose next step the caller may take, never
 * their own, and says which step that is; a claim's state reads as its person reads it. Each row
 * names the person, the day sent, the total and how many lines are over their limit, and opens the
 * claim. Pages follow the server's keyset (`cursor`).
 */
export function ExpenseClaimsScreen({
  entityId,
  view,
  page,
  first,
  companies,
  canPay,
}: {
  entityId: number;
  view: ExpenseApprovalView;
  page: ExpenseApprovalPageDto;
  /** Whether this is the list's first page. */
  first: boolean;
  /** The companies the caller may choose between, by id. */
  companies: Record<number, string>;
  /** Accounts' payments: `finance.payment.write` for the company. */
  canPay: boolean;
}) {
  const t = useTranslations('finance.expenses');
  const router = useRouter();
  const ids = Object.keys(companies).map(Number);

  const columns: DataGridColumn<ExpenseApprovalRowDto>[] = [
    {
      id: 'person',
      header: t('columns.person'),
      primary: true,
      cell: (r) => (
        <Link
          href={expenseClaimHref(r.entityId, r.id)}
          className="text-accent-text hover:underline"
        >
          {r.person}
        </Link>
      ),
    },
    {
      id: 'submitted',
      header: t('columns.submitted'),
      cell: (r) => formatDate(r.submittedAt),
    },
    { id: 'total', header: t('columns.total'), numeric: true, cell: (r) => formatRupees(r.total) },
    {
      id: 'limit',
      header: t('columns.limit'),
      cell: (r) =>
        r.overLimitLines === 0 ? (
          <span className="text-text-muted">{t('withinLimit')}</span>
        ) : (
          <StatusBadge tone="warning">{t('overLimit', { count: r.overLimitLines })}</StatusBadge>
        ),
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: (r) => (
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={EXPENSE_STATE_TONE[r.state]}>{t(`states.${r.state}`)}</StatusBadge>
          {view === 'waiting' && (r.state === 'submitted' || r.state === 'manager_approved') ? (
            <span className="text-text-muted text-sm">{t(`yourTurn.${r.state}`)}</span>
          ) : null}
          {r.mine ? <span className="text-text-muted text-sm">{t('yours')}</span> : null}
        </span>
      ),
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        {ids.length > 1 ? (
          <Field id="expense-company" label={t('company')} className="min-w-56">
            <Select
              value={String(entityId)}
              onChange={(e) => {
                router.push(expenseClaimsHref(Number(e.target.value), view));
              }}
            >
              {ids.map((id) => (
                <option key={id} value={id}>
                  {companies[id]}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {canPay ? (
          <Button asChild variant="secondary">
            <Link href={reimbursementsHref(entityId)}>{t('openPayments')}</Link>
          </Button>
        ) : null}
      </div>
      <nav aria-label={t('views')}>
        <ul className="flex flex-wrap gap-2">
          {EXPENSE_APPROVAL_VIEWS.map((v) => (
            <li key={v}>
              <Button asChild size="sm" variant={v === view ? 'primary' : 'ghost'}>
                <Link
                  href={expenseClaimsHref(entityId, v)}
                  aria-current={v === view ? 'page' : undefined}
                >
                  {t(`viewNames.${v}`)}
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      </nav>
      <DataGrid
        caption={t('caption', { view: t(`viewNames.${view}`) })}
        columns={columns}
        rows={page.items}
        rowKey={(r) => r.id}
        empty={<EmptyState message={view === 'waiting' ? t('emptyWaiting') : t('empty')} />}
      />
      {first && page.nextCursor === null ? null : (
        <div className="flex flex-wrap gap-2">
          {first ? null : (
            <Button asChild variant="secondary">
              <Link href={expenseClaimsHref(entityId, view)}>{t('firstPage')}</Link>
            </Button>
          )}
          {page.nextCursor === null ? null : (
            <Button asChild variant="secondary">
              <Link href={expenseClaimsHref(entityId, view, page.nextCursor)}>{t('nextPage')}</Link>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
