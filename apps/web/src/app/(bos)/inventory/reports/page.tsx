import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { INVENTORY_REPORTS } from '../../../../screens/contract-values';
import { companyParam } from '../../../../screens/customers';
import { reportHref } from '../../../../screens/inventory-reports';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-home'),
    (await getTranslations('inventoryReports'))('title'),
  );
}

const CARD =
  'bg-surface border-border hover:border-border-strong hover:bg-surface-2 flex h-full flex-col gap-1 rounded-lg border p-4 transition-colors duration-(--motion-fast) ease-out';

/**
 * Inventory › Stock reports (H4, docs/03-roadmap-appendix/phase3.md §8.2, brief point 4): the five
 * stock reports, for whoever reads stock, and H1's stock value for a holder of
 * `finance.cost.read`, each with what it shows. `?company=` carries the company chosen on the
 * Inventory overview.
 */
export default async function InventoryReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, can } = await screenAccess(navRequires('inventory-home'));
  const asked = companyParam((await searchParams).company);
  const company =
    asked !== undefined && principal.entityIds.includes(asked) ? String(asked) : undefined;
  const t = await getTranslations('inventoryReports');
  const entries = [
    ...INVENTORY_REPORTS.map((key) => ({ key, href: reportHref(key, { company }) })),
    ...(can('finance.cost.read', 'entity')
      ? [{ key: 'valuation' as const, href: '/inventory/valuation' as Route }]
      : []),
  ];
  return (
    <Page width="detail" title={t('title')} description={t('intro')}>
      <ul aria-label={t('library')} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {entries.map((entry) => (
          <li key={entry.key}>
            <Link href={entry.href} className={CARD}>
              <span className="font-semibold">{t(`entries.${entry.key}.title`)}</span>
              <span className="text-text-muted text-sm">{t(`entries.${entry.key}.line`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}
