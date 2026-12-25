import type { ExpenseApprovalClaimDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readExpenseClaim } from '../../../../../actions/expense-approval';
import { DateTime, momentValues } from '../../../../../components/date-time';
import { ApproveClaim, TurnDownClaim } from '../../../../../components/finance/claim-questions';
import { ClaimSpends } from '../../../../../components/finance/claim-spends';
import { dayValues } from '../../../../../components/finance/day';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navAnyOf, navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import {
  claimsPlace,
  EXPENSE_STATE_TONE,
  expenseClaimsHref,
} from '../../../../../screens/expense-approval';
import { formatRupees } from '../../../../../screens/format';
import { anyOf } from '../../../../../screens/goes-to';
import { moneyCompany, recordId } from '../../../../../screens/money-company';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-expenses'),
    (await getTranslations('expenseClaims'))('title'),
    navAnyOf('finance-expenses'),
  );
}

/**
 * One expense claim for whoever decides or pays it (docs/03-roadmap-appendix/phase5.md §8.1): what
 * it waits for, its spends with each receipt beside it, and who took each step. `?company=` names
 * its company; a claim the caller does not read, or a draft, shows the not-found screen.
 */
export default async function ExpenseClaimPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('finance-expenses'));
  const { can } = screen;
  if (!navAnyOf('finance-expenses').some((g) => can(g.key, g.scope))) notFound();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const claimId = recordId(id);
  const company = moneyCompany(screen, query.company);
  const [t, read] = await Promise.all([
    getTranslations('expenseClaims'),
    readExpenseClaim({ id: claimId, entityId: company.entityId }),
  ]);
  const decides = can('finance.expense.approve', 'team') || can('finance.expense.verify', 'entity');
  const back = {
    href: expenseClaimsHref(company.param, claimsPlace(query, decides ? 'waiting' : 'approved')),
    label: t('title'),
  };
  if (!read.ok) {
    if (read.error === 'expense_claim_missing') notFound();
    return (
      <Page title={t('claim.title')} back={back} width="detail">
        <ReadFailed
          title={t('claim.failed')}
          failure={firstFailure(read) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const claim = read.data;
  const states = await getTranslations('finance.expenses.states');
  const over = claim.lines.filter((line) => line.overLimit).length;
  const step = claim.can.managerApprove
    ? 'manager'
    : claim.can.accountsApprove
      ? 'accounts'
      : undefined;
  const taken = (at: { by: string; at: string } | null) =>
    at === null ? t('claim.notYet') : t.rich('claim.taken', { by: at.by, ...momentValues(at.at) });

  return (
    <Page
      width="detail"
      back={back}
      title={claim.person}
      badge={
        over > 0 && step !== undefined ? (
          <StatusBadge tone="danger">{t('overLimit', { count: over })}</StatusBadge>
        ) : (
          <StatusBadge tone={EXPENSE_STATE_TONE[claim.state]}>{states(claim.state)}</StatusBadge>
        )
      }
      description={t.rich('claim.about', {
        total: formatRupees(claim.total),
        count: claim.lines.length,
        company: company.name,
        ...dayValues(claim.submittedAt),
      })}
      secondary={
        claim.can.reject && (claim.state === 'submitted' || claim.state === 'manager_approved') ? (
          <TurnDownClaim claim={claim} step={claim.state} />
        ) : null
      }
      primary={step === undefined ? null : <ApproveClaim claim={claim} step={step} />}
    >
      <ClaimBand claim={claim} />
      <ClaimSpends lines={claim.lines} total={claim.total} />
      <Section title={t('claim.steps')}>
        <div className="max-w-form">
          <Facts
            items={[
              {
                id: 'sent',
                label: t('claim.sent'),
                value: <DateTime value={claim.submittedAt} />,
              },
              {
                id: 'manager',
                label: t('claim.manager'),
                value: taken(claim.managerApproval),
              },
              {
                id: 'accounts',
                label: t('claim.accounts'),
                value: taken(claim.accountsApproval),
              },
              ...(claim.reimbursedAt === null
                ? []
                : [
                    {
                      id: 'paid',
                      label: t('claim.paid'),
                      value: <DateTime value={claim.reimbursedAt} />,
                    },
                  ]),
            ]}
          />
        </div>
      </Section>
    </Page>
  );
}

/** What the claim waits for and who moves it on, or how it ended. */
async function ClaimBand({ claim }: { claim: ExpenseApprovalClaimDto }) {
  const t = await getTranslations('expenseClaims.band');
  if (claim.can.managerApprove || claim.can.accountsApprove) {
    return (
      <WaitBand
        tone="you"
        title={t('you')}
        detail={t(claim.can.managerApprove ? 'youManager' : 'youAccounts')}
      />
    );
  }
  switch (claim.state) {
    case 'submitted':
    case 'manager_approved':
      return (
        <WaitBand
          tone="others"
          title={
            claim.state === 'manager_approved'
              ? t('waitsAccounts')
              : claim.goesTo.length === 0
                ? t('waitsNobody')
                : t('waitsFor', { names: anyOf(claim.goesTo) })
          }
          detail={
            claim.mine
              ? t('mine')
              : t(claim.state === 'submitted' ? 'waitsManagerNote' : 'waitsAccountsNote')
          }
        />
      );
    case 'approved':
      return <NoticeBand tone="done" title={t('approved')} detail={t('approvedNote')} />;
    case 'reimbursed':
      return <NoticeBand tone="done" title={t('paid')} detail={t('paidNote')} />;
    case 'rejected':
      return (
        <NoticeBand
          tone="plain"
          title={
            claim.rejection === null
              ? t('turnedDown')
              : t.rich('turnedDownBy', {
                  person: claim.rejection.by,
                  ...dayValues(claim.rejection.at),
                })
          }
          detail={claim.rejection?.reason}
        />
      );
    default:
      return null;
  }
}
