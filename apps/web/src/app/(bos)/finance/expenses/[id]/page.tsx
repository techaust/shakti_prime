import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readExpenseClaim } from '../../../../../actions/expense-approval';
import { ExpenseClaimScreen } from '../../../../../components/finance/expense-claim-screen';
import { FailureMessage } from '../../../../../components/screens/failure';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navAnyOf, navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-expenses'),
    (await getTranslations('finance.expenses'))('title'),
  );
}

/**
 * One expense claim for its approvers (FN5, docs/03-roadmap-appendix/phase5.md §8.1). `?company=`
 * names the claim's company; a claim the caller does not read, or a draft, shows the not-found
 * screen.
 */
export default async function ExpenseClaimPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = screenAccess(navRequires('finance-expenses'));
  const { principal, access, activeEntityId, can } = await guard;
  if (!navAnyOf('finance-expenses').some((g) => can(g.key, g.scope))) notFound();
  const { id } = await params;
  const asked = companyParam((await searchParams).company);
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined || !principal.entityIds.includes(entityId) || !UUID.test(id)) {
    notFound();
  }
  const claim = await readExpenseClaim({ id, entityId });
  if (!claim.ok && claim.error === 'expense_claim_missing') notFound();
  if (!claim.ok) {
    const t = await getTranslations('finance.expenses');
    return (
      <Page title={t('title')} width="detail">
        <FailureMessage failure={firstFailure(claim)} />
      </Page>
    );
  }
  return (
    <DrawnFor>
      <ExpenseClaimScreen claim={claim.data} company={companyNames(access)[entityId] ?? ''} />
    </DrawnFor>
  );
}
