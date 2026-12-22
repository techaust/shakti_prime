import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import {
  listStockValuationChecks,
  readStockValuationHistory,
} from '../../../../actions/stock-valuation';
import { StockValuationScreen } from '../../../../components/finance/stock-valuation-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';
import { istMonth, monthParam } from '../../../../screens/stock-valuation';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('stock-valuation-checks'),
    (await getTranslations('stockValuation'))('title'),
  );
}

/**
 * Finance › Month-end stock check (FN4, docs/03-roadmap-appendix/phase5.md §7.3): the guard asks
 * `finance.recon.write` and `finance.cost.read` for a company, so no value reaches a person
 * without the cost grant; recording and correcting also need `inventory.stock.read`, which the
 * BOS value is read with. `?company=` chooses the company, `?month=` (`YYYY-MM`) opens a month.
 */
export default async function StockValuationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = screenAccess(navRequires('stock-valuation-checks'));
  const { principal, access, activeEntityId, can } = await guard;
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const month = monthParam(query.month);
  const t = await getTranslations('stockValuation');
  const names = companyNames(access);
  const [page, history] = await Promise.all([
    listStockValuationChecks({ entityId, limit: 24 }),
    month === undefined ? undefined : readStockValuationHistory({ entityId, month }),
  ]);
  const failure = firstFailure(page, ...(history === undefined ? [] : [history]));
  return (
    <Page title={t('title')} description={t('intro')} width="detail">
      {page.ok && failure === undefined ? (
        <StockValuationScreen
          // A save reads the page again: the grid starts afresh from the rows as they now stand.
          key={`${String(entityId)}/${page.data.items.map((c) => c.id).join(',')}`}
          entityId={entityId}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
          initial={page.data}
          selected={history?.ok === true ? history.data : undefined}
          currentMonth={istMonth(new Date())}
          canRecord={can('inventory.stock.read', 'entity')}
        />
      ) : (
        <FailureMessage failure={failure} />
      )}
    </Page>
  );
}
