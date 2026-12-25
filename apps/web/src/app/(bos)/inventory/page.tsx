import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { InventoryHome } from '../../../components/inventory/home';
import { StockTabs } from '../../../components/inventory/stock-tabs';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { screenAccess, screenTitle } from '../../../screens/access';
import { companyParam } from '../../../screens/customers';
import { homeCompanies } from '../../../screens/inventory-home';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-home'),
    (await getTranslations('inventoryHome'))('title'),
  );
}

/**
 * Inventory › Inventory overview (H4, docs/03-roadmap-appendix/phase3.md §8.2, PRD RPT-01): for
 * every company of the request where the person reads stock (`inventory.stock.read`), or the one
 * `?company=` names, what waits on the stores today, each figure a link to its list, and the stock
 * reports.
 */
export default async function InventoryHomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-home'));
  const t = await getTranslations('inventoryHome');
  const asked = companyParam((await searchParams).company);
  const all = homeCompanies(principal.entityIds, access.entities);
  // The company the other tabs of Stock are of, or every company the person reads stock in.
  const companies = asked === undefined ? all : all.filter((c) => c.entityId === asked);
  if (asked !== undefined && companies.length === 0) notFound();
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      tabs={<StockTabs current="overview" grants={principal.permissions} company={asked} />}
    >
      <InventoryHome
        companies={companies}
        noMovementDays={WORKSHOP_DEFAULTS.stock.noMovementDays}
      />
    </Page>
  );
}
