import type { ExpenseApprovalRowDto, ExpenseClaimSumDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import {
  daysApart,
  EXPENSE_STATE_TONE,
  expenseClaimHref,
  type ClaimsPlace,
} from '../../screens/expense-approval';
import { formatCount, formatRupees } from '../../screens/format';
import { ApproveClaim } from './claim-questions';
import { Day } from './day';

/** Whether every spend is within a limit; a spend without one is never called within it. */
async function Limits({ row }: { row: ExpenseApprovalRowDto }) {
  const t = await getTranslations('finance.expenses');
  const words = await getTranslations('expenseClaims');
  return (
    <span className="flex flex-col items-start gap-0.5">
      {row.overLimitLines > 0 ? (
        <StatusBadge tone="danger">{words('overLimit', { count: row.overLimitLines })}</StatusBadge>
      ) : row.withinLimits ? (
        <span>{words('withinLimits')}</span>
      ) : (
        <span className="text-text-muted">{words('noLimit')}</span>
      )}
      <span className="text-text-muted text-body-dense">
        {row.categories.map((category) => t(`categories.${category}`)).join(', ')}
      </span>
    </span>
  );
}

/**
 * The claims of a tab of Expense claims, or of a state: whose, when sent and how long it has
 * waited, what for and whether it is within the limits, where it stands and its sum. The row's one
 * button opens the claim; a claim whose every spend is within a limit can be approved from here.
 */
export async function ExpenseClaimsList({
  rows,
  sum,
  company,
  place,
  now,
}: {
  rows: readonly ExpenseApprovalRowDto[];
  /** What the whole tab adds up to; left out for a state of the filter, which nobody added up. */
  sum?: ExpenseClaimSumDto | undefined;
  company: string | undefined;
  place: ClaimsPlace;
  now: Date;
}) {
  const t = await getTranslations('expenseClaims');
  const states = await getTranslations('finance.expenses');
  const waiting = place.state === undefined && place.tab === 'waiting';
  const undecided = (row: ExpenseApprovalRowDto) =>
    row.state === 'submitted' || row.state === 'manager_approved';
  return (
    <PlainTable
      caption={
        place.state === undefined
          ? t(`caption.${place.tab}`)
          : t('captionState', { state: states(`states.${place.state}`) })
      }
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        {
          id: 'person',
          header: t('columns.person'),
          primary: true,
          cell: (row) => (
            <span className="flex flex-col">
              <Link
                href={expenseClaimHref(company, row.id, place)}
                className="font-semibold hover:underline"
              >
                {row.person}
              </Link>
              {row.mine ? (
                <span className="text-text-muted text-body-dense font-normal">{t('yours')}</span>
              ) : null}
            </span>
          ),
        },
        {
          id: 'sent',
          header: t('columns.sent'),
          cell: (row) => (
            <span className="flex flex-col">
              <Day value={row.submittedAt} />
              {undecided(row) ? (
                <span className="text-text-muted text-body-dense">
                  {t('waited', { count: daysApart(row.submittedAt, now) })}
                </span>
              ) : null}
            </span>
          ),
        },
        { id: 'spends', header: t('columns.spends'), cell: (row) => <Limits row={row} /> },
        {
          id: 'state',
          header: waiting ? t('columns.turn') : t('columns.where'),
          cell: (row) =>
            waiting && undecided(row) ? (
              t(row.state === 'submitted' ? 'yourTurn.manager' : 'yourTurn.accounts')
            ) : (
              <StatusBadge tone={EXPENSE_STATE_TONE[row.state]}>
                {states(`states.${row.state}`)}
              </StatusBadge>
            ),
        },
        {
          id: 'total',
          header: t('columns.total'),
          align: 'end',
          numeric: true,
          cell: (row) => <span className="font-semibold">{formatRupees(row.total)}</span>,
        },
      ]}
      actions={{
        label: t('columns.action'),
        cell: (row) =>
          waiting && row.withinLimits ? (
            <ApproveClaim
              onRow
              claim={row}
              step={row.state === 'submitted' ? 'manager' : 'accounts'}
            />
          ) : (
            <Button asChild size="sm" variant="secondary">
              <Link
                href={expenseClaimHref(company, row.id, place)}
                prefetch={false}
                aria-label={t('openOf', { person: row.person })}
              >
                {t('open')}
              </Link>
            </Button>
          ),
      }}
      {...(sum === undefined
        ? {}
        : {
            foot: {
              label: t('total', { count: sum.claims, shown: formatCount(sum.claims) }),
              values: { total: formatRupees(sum.total) },
            },
          })}
    />
  );
}
