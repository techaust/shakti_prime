import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  listExpenseReimbursements,
  previewExpenseReimbursement,
} from '../../../../../actions/expense-approval';
import { ExpenseReimbursementsScreen } from '../../../../../components/finance/expense-reimbursements-screen';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';
import { payableMonths } from '../../../../../screens/expense-approval';
import { firstFailure } from '../../../../../screens/result';
import { istMonth, monthParam } from '../../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

/** The monthly payments are Accounts': `finance.payment.write` for the company. */
const PAYS = { key: 'finance.payment.write', scope: 'entity' } as const;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    [...navRequires('finance-expenses'), PAYS],
    (await getTranslations('finance.expenses.payments'))('title'),
  );
}

/**
 * Finance › Expense claims › Monthly payments (FN5, docs/03-roadmap-appendix/phase5.md §8.1, PRD
 * FIN-07): a company's runs and their files, and paying a month that is over. `?company=` chooses
 * the company, `?month=` (`YYYY-MM`) the month to pay.
 */
export default async function ExpenseReimbursementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess([
    ...navRequires('finance-expenses'),
    PAYS,
  ]);
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const months = payableMonths(istMonth(new Date()));
  const month = monthParam(query.month);
  const chosen = month !== undefined && months.includes(month) ? month : undefined;
  const t = await getTranslations('finance.expenses.payments');
  const [runs, preview] = await Promise.all([
    listExpenseReimbursements({ entityId }),
    chosen === undefined ? undefined : previewExpenseReimbursement({ entityId, month: chosen }),
  ]);
  const failure = firstFailure(runs, ...(preview === undefined ? [] : [preview]));
  const names = companyNames(access);
  return (
    <Page title={t('title')} description={t('intro')} width="detail">
      {runs.ok && failure === undefined ? (
        <ExpenseReimbursementsScreen
          entityId={entityId}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
          runs={runs.data.runs}
          months={months}
          preview={preview?.ok === true ? preview.data : undefined}
        />
      ) : (
        <FailureMessage failure={failure} />
      )}
    </Page>
  );
}
