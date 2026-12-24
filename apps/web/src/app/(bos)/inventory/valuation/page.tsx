import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readStockValuation } from '../../../../actions/inventory';
import { StockTabs } from '../../../../components/inventory/stock-tabs';
import { ValuationDownload } from '../../../../components/inventory/valuation-download';
import { ValuationScreen } from '../../../../components/inventory/valuation-screen';
import { ReadFailed } from '../../../../components/screens/read-failed';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { istDate } from '../../../../screens/inventory';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-valuation'),
    (await getTranslations('inventory.valuation'))('title'),
  );
}

/**
 * Inventory › Stock valuation (`finance.cost.read`, docs/03-roadmap-appendix/phase3.md §6.2): one
 * company's stock at the close of a date, per hub and category. `?company=` and `?date=`
 * (`YYYY-MM-DD`, today in India by default) choose what is valued. It is the report library's stock
 * valuation too (RP1a): its Download, for a holder of `reports.read` and `reports.export`, goes
 * through the audited `reports.report.export`.
 */
export default async function ValuationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = screenAccess(navRequires('inventory-valuation'));
  const { principal, access, activeEntityId } = await guard;
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const today = istDate(new Date());
  const date =
    typeof query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.date) && query.date <= today
      ? query.date
      : today;
  const t = await getTranslations('inventory.valuation');
  const names = companyNames(access);
  const valuation = await readStockValuation({ entityId, asOf: date });
  const canExport =
    hasGrant(principal.permissions, 'reports.read', 'team') &&
    hasGrant(principal.permissions, 'reports.export', 'team');
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      {...(canExport && valuation.ok && valuation.data.rows.length > 0
        ? { secondary: <ValuationDownload entityId={entityId} asOf={date} /> }
        : {})}
      tabs={<StockTabs current="value" grants={principal.permissions} company={asked} />}
    >
      {valuation.ok ? (
        <ValuationScreen
          key={entityId}
          valuation={valuation.data}
          futureAsked={typeof query.date === 'string' && query.date > today}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
        />
      ) : (
        <ReadFailed
          title={t('failed')}
          failure={firstFailure(valuation) ?? { error: 'internal', attempt: 0 }}
        />
      )}
    </Page>
  );
}
