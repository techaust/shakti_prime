import type { ExpenseClaimDto, ExpenseClaimProgressDto, MyExpensesDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { istDate } from '../../screens/attendance';
import { daysLater } from '../../screens/calendar-days';
import { EXPENSE_STATE_TONE } from '../../screens/expense-approval';
import { formatDate, formatRupees } from '../../screens/format';
import { anyOf } from '../../screens/goes-to';
import { myClaimHref } from '../../screens/my-work';

/** A person's claims, newest first: what each was for, where it is now, and its total. */
export async function MyClaims({
  screen,
  companies,
  today,
}: {
  screen: MyExpensesDto;
  /** The companies' names, when the person claims in several. */
  companies: Readonly<Record<number, string>> | undefined;
  today: string;
}) {
  const t = await getTranslations('myWork.claims');
  const states = await getTranslations('finance.expenses.states');
  const goesTo = new Map(screen.goesTo.map((g) => [g.entityId, g.names]));
  const progress = new Map(screen.progress.map((p) => [p.claimId, p]));
  const dayOf = (claim: ExpenseClaimDto) => {
    const day = istDate(claim.createdAt);
    if (day === today) return t('today');
    return day === daysLater(today, -1) ? t('yesterday') : formatDate(day);
  };
  const columns: PlainTableColumn<ExpenseClaimDto>[] = [
    {
      id: 'claim',
      header: t('claim'),
      primary: true,
      cell: (c) => (
        <Link
          href={myClaimHref(c.id)}
          aria-label={t('openLabel', { day: dayOf(c), total: formatRupees(c.total) })}
          className="font-medium whitespace-nowrap"
        >
          <time dateTime={istDate(c.createdAt)}>{dayOf(c)}</time>
        </Link>
      ),
    },
    {
      id: 'what',
      header: t('what'),
      cell: ({ lines: [first, ...rest] }) =>
        first === undefined
          ? t('noSpends')
          : rest.length === 0
            ? first.description
            : t('more', { first: first.description, count: rest.length }),
    },
    ...(companies === undefined
      ? []
      : [
          {
            id: 'company',
            header: t('company'),
            cell: (c: ExpenseClaimDto) => companies[c.entityId] ?? '',
          },
        ]),
    {
      id: 'where',
      header: t('where'),
      cell: (c) => (
        <>
          <StatusBadge tone={EXPENSE_STATE_TONE[c.state]}>{states(c.state)}</StatusBadge>
          <span className="text-text-muted text-body-dense block break-words">
            {whereItIs(c, progress.get(c.id), goesTo.get(c.entityId) ?? [], t)}
          </span>
        </>
      ),
    },
    {
      id: 'total',
      header: t('total'),
      align: 'end',
      numeric: true,
      cell: (c) => formatRupees(c.total),
    },
  ];
  return (
    <PlainTable
      caption={t('caption')}
      columns={columns}
      rows={screen.claims}
      rowKey={(c) => c.id}
    />
  );
}

/** Who has the claim now and since when, or how it ended. */
function whereItIs(
  claim: ExpenseClaimDto,
  steps: ExpenseClaimProgressDto | undefined,
  goesTo: readonly string[],
  t: Awaited<ReturnType<typeof getTranslations<'myWork.claims'>>>,
): string | null {
  const on = (at: string | null | undefined, key: 'managerApproved' | 'reimbursed') =>
    at == null ? null : t(`at.${key}`, { day: formatDate(istDate(at)) });
  switch (claim.state) {
    case 'draft':
      return t('at.draft');
    case 'submitted':
      return goesTo.length === 0
        ? t('at.submittedToNobody')
        : t('at.submitted', {
            names: anyOf(goesTo),
            day: formatDate(istDate(claim.submittedAt ?? claim.createdAt)),
          });
    case 'manager_approved':
      return on(steps?.managerApprovedAt, 'managerApproved');
    case 'approved':
      return t('at.approved');
    case 'reimbursed':
      return on(steps?.reimbursedAt, 'reimbursed');
    case 'rejected':
      return steps?.rejectionReason ?? null;
  }
}
