import { UPLOAD_LIMITS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { getMyExpenses } from '../../../actions/expenses';
import { MyExpensesScreen } from '../../../components/expenses/my-expenses-screen';
import { FailureMessage } from '../../../components/screens/failure';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { screenAccess, screenTitle } from '../../../screens/access';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('my-expenses'), (await getTranslations('expenses'))('title'));
}

/** A receipt's limits, from `UPLOAD_LIMITS`. */
function receiptLimit() {
  const found = UPLOAD_LIMITS.expense_receipt;
  if (found === undefined) throw new Error('expense_receipt has no upload limit');
  return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
}

/**
 * My expenses (docs/03-roadmap-appendix/phase4.md §8.5, PRD FIN-07): the person's own claims,
 * each started, changed while a draft and sent for approval with a receipt on every spend.
 */
export default async function MyExpensesPage() {
  const { principal, access } = await screenAccess(navRequires('my-expenses'));
  const t = await getTranslations('expenses');
  const screen = await getMyExpenses();
  const companies = access.entities
    .filter((e) => principal.entityIds.includes(e.entityId))
    .map((e) => ({ id: e.entityId, name: e.entityName }));
  return (
    <Page title={t('title')} description={t('intro')}>
      {screen.ok ? (
        <MyExpensesScreen
          initial={screen.data}
          companies={companies}
          receiptLimit={receiptLimit()}
        />
      ) : (
        <FailureMessage failure={firstFailure(screen)} />
      )}
    </Page>
  );
}
