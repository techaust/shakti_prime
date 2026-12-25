import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listExpenseClaims } from '../../../../actions/expense-approval';
import { ExpenseClaimsScreen } from '../../../../components/finance/expense-claims-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navAnyOf, navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { cursorParam, viewParam } from '../../../../screens/expense-approval';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-expenses'),
    (await getTranslations('finance.expenses'))('title'),
  );
}

/**
 * Finance › Expense claims (FN5, docs/03-roadmap-appendix/phase5.md §8.1): for a holder of
 * `finance.expense.approve` (a team lead's people at the narrowest), `finance.expense.verify` or
 * `finance.payment.write`. `?company=` chooses the company, `?view=` the list (Waiting for me by
 * default for a decider, else Approved), `?cursor=` the page after another.
 */
export default async function ExpenseClaimsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = screenAccess(navRequires('finance-expenses'));
  const { principal, access, activeEntityId, can } = await guard;
  if (!navAnyOf('finance-expenses').some((g) => can(g.key, g.scope))) notFound();
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const decides = can('finance.expense.approve', 'team') || can('finance.expense.verify', 'entity');
  const view = viewParam(query.view) ?? (decides ? 'waiting' : 'approved');
  const cursor = cursorParam(query.cursor);
  const t = await getTranslations('finance.expenses');
  const page = await listExpenseClaims({ entityId, view, cursor });
  const names = companyNames(access);
  return (
    <Page title={t('title')} description={t('intro')}>
      {page.ok ? (
        <ExpenseClaimsScreen
          entityId={entityId}
          view={view}
          page={page.data}
          first={cursor === null}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
          canPay={can('finance.payment.write', 'entity')}
        />
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}
