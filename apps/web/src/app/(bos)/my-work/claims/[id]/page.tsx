import type { ExpenseApprovalClaimDto, ExpenseClaimDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { readExpenseClaim } from '../../../../../actions/expense-approval';
import { getMyExpenses } from '../../../../../actions/expenses';
import { DateTime, momentValues } from '../../../../../components/date-time';
import { ClaimEditor } from '../../../../../components/expenses/claim-editor';
import { claimHolding, editLine } from '../../../../../components/expenses/claim-lines';
import { ClaimSpends } from '../../../../../components/finance/claim-spends';
import { dayValues } from '../../../../../components/finance/day';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { istDate } from '../../../../../screens/attendance';
import { EXPENSE_STATE_TONE } from '../../../../../screens/expense-approval';
import { formatDate, formatRupees } from '../../../../../screens/format';
import { anyOf } from '../../../../../screens/goes-to';
import { recordId } from '../../../../../screens/money-company';
import { copyClaimHref, MY_CLAIMS_HREF, myClaimHref } from '../../../../../screens/my-work';
import { receiptLimit } from '../../../../../screens/receipt-limit';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('my-expenses'), (await getTranslations('nav'))('myExpenses'));
}

/**
 * One claim of the person's own (docs/runs/phase7/vs-people.md point 15): a draft opens in its
 * form; one sent is read, its spends beside their receipts, with who has it and who took each
 * step. One turned down goes into a new claim, or to the claim that holds its receipts already.
 */
export default async function MyClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const screen = await screenAccess(navRequires('my-expenses'));
  const id = recordId((await params).id);
  const [t, words, own] = await Promise.all([
    getTranslations('myWork.claims.one'),
    getTranslations('myWork'),
    getMyExpenses(),
  ]);
  const back = { href: MY_CLAIMS_HREF, label: words('yourClaims') };
  const failed = (answer: { error: string; reference?: string | undefined }) => (
    <Page title={words('tabs.claims')} back={back} width="detail">
      <ReadFailed
        title={t('failed')}
        failure={{ error: answer.error, reference: answer.reference, attempt: 0 }}
      />
    </Page>
  );
  if (!own.ok) return failed(own);
  const { claims, companies, projects, claimedProjects, goesTo } = own.data;
  const mine = claims.find((c) => c.id === id);
  if (mine === undefined) notFound();
  const names = companyNames(screen.access);
  if (mine.state === 'draft') {
    return (
      <ClaimEditor
        key={mine.id}
        editing={{
          id: mine.id,
          entityId: mine.entityId,
          known: true,
          lines: mine.lines.map((l) => editLine(l, l.id)),
        }}
        savedAt={mine.updatedAt}
        screen={{ projects, claimedProjects }}
        companies={companies.map((c) => ({ id: c, name: names[c] ?? '' }))}
        receiptLimit={receiptLimit()}
        goesTo={goesTo}
      />
    );
  }
  const read = await readExpenseClaim({ id, entityId: mine.entityId });
  if (!read.ok) {
    if (read.error === 'expense_claim_missing') notFound();
    return failed(read);
  }
  const claim = read.data;
  const states = await getTranslations('finance.expenses.states');
  const day = formatDate(istDate(mine.createdAt));
  const held = claim.state === 'rejected' ? claimHolding(mine, claims) : undefined;
  const about = { count: claim.lines.length, total: formatRupees(claim.total) };
  return (
    <Page
      width="detail"
      back={back}
      title={t('title', { day })}
      badge={
        <StatusBadge tone={EXPENSE_STATE_TONE[claim.state]}>{states(claim.state)}</StatusBadge>
      }
      description={
        companies.length > 1
          ? t('aboutIn', { ...about, company: names[mine.entityId] ?? '' })
          : t('about', about)
      }
      primary={
        claim.state !== 'rejected' ? null : (
          <Button asChild>
            {held === undefined ? (
              <Link href={copyClaimHref(claim.id)}>{t('copy')}</Link>
            ) : (
              <Link href={myClaimHref(held.id)}>{t('openCopy')}</Link>
            )}
          </Button>
        )
      }
    >
      <ClaimStands claim={claim} held={held} />
      <ClaimSpends lines={claim.lines} total={claim.total} />
      <ClaimSteps claim={claim} />
    </Page>
  );
}

/** Who has the claim now, or how it ended and what the person can do about it. */
async function ClaimStands({
  claim,
  held,
}: {
  claim: ExpenseApprovalClaimDto;
  held: ExpenseClaimDto | undefined;
}) {
  const t = await getTranslations('expenseClaims.band');
  const words = await getTranslations('myWork.claims.one');
  switch (claim.state) {
    case 'submitted':
      return (
        <WaitBand
          tone="others"
          title={
            claim.goesTo.length === 0
              ? t('waitsNobody')
              : t('waitsFor', { names: anyOf(claim.goesTo) })
          }
          detail={t('waitsManagerNote')}
        />
      );
    case 'manager_approved':
      return <WaitBand tone="others" title={t('waitsAccounts')} detail={t('waitsAccountsNote')} />;
    case 'approved':
      return <NoticeBand tone="done" title={t('approved')} detail={t('approvedNote')} />;
    case 'reimbursed':
      return <NoticeBand tone="done" title={t('paid')} detail={t('paidNote')} />;
    case 'rejected':
      return (
        <NoticeBand
          tone="failed"
          title={
            claim.rejection === null
              ? t('turnedDown')
              : t.rich('turnedDownBy', {
                  person: claim.rejection.by,
                  ...dayValues(istDate(claim.rejection.at)),
                })
          }
          detail={
            <>
              {claim.rejection === null ? null : (
                <span className="block">{claim.rejection.reason}</span>
              )}
              <span className="block">
                {held === undefined
                  ? words('copyNote')
                  : words('copiedNote', {
                      day: formatDate(istDate(held.createdAt)),
                      total: formatRupees(held.total),
                    })}
              </span>
            </>
          }
        />
      );
    default:
      return null;
  }
}

/** Each step with who took it and when; the ones still to come say so. */
async function ClaimSteps({ claim }: { claim: ExpenseApprovalClaimDto }) {
  const t = await getTranslations('expenseClaims.claim');
  const taken = (at: { by: string; at: string } | null) =>
    at === null ? t('notYet') : t.rich('taken', { by: at.by, ...momentValues(at.at) });
  // Once turned down, the steps that never came are not said to be still open.
  const ended = claim.state === 'rejected';
  return (
    <Section title={t('steps')}>
      <div className="max-w-form">
        <Facts
          items={[
            { id: 'sent', label: t('sent'), value: <DateTime value={claim.submittedAt} /> },
            ...(ended && claim.managerApproval === null
              ? []
              : [{ id: 'manager', label: t('manager'), value: taken(claim.managerApproval) }]),
            ...(ended && claim.accountsApproval === null
              ? []
              : [{ id: 'accounts', label: t('accounts'), value: taken(claim.accountsApproval) }]),
            ...(claim.reimbursedAt === null
              ? []
              : [{ id: 'paid', label: t('paid'), value: <DateTime value={claim.reimbursedAt} /> }]),
          ]}
        />
      </div>
    </Section>
  );
}
