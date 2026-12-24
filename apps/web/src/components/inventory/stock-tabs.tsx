import type { PermissionGrant } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { visibleNav } from '../../screens/menu-access';
import { tabCount } from '../../screens/tab-count';

/** The views of Stock and the screens beside them, in the order of their tabs. */
export type StockTabKey = 'low' | 'items' | 'hubs' | 'overview' | 'value';

/**
 * The tabs of Stock, the same on each of its screens: what runs low, every item, then the hubs, the
 * overview and the value for whoever opens them. The two lists carry their numbers where the page
 * has read them; what runs low stands out for a person who can order.
 */
export async function StockTabs({
  current,
  grants,
  low,
  items,
  company,
  lowIsYours = false,
}: {
  current: StockTabKey;
  grants: readonly PermissionGrant[];
  low?: number | null;
  items?: number | null;
  /** The company chosen in the address, kept from tab to tab. */
  company?: number | undefined;
  lowIsYours?: boolean;
}) {
  const t = await getTranslations('inventory.stockTabs');
  const open = new Set(visibleNav(grants).map((screen) => screen.id));
  const of = company === undefined ? '' : `company=${String(company)}`;
  const tabs = [
    { key: 'low', screen: 'inventory-stock', href: `/inventory/stock?view=low&${of}`, count: low },
    {
      key: 'items',
      screen: 'inventory-stock',
      href: `/inventory/stock?view=items&${of}`,
      count: items,
    },
    { key: 'hubs', screen: 'inventory-hubs', href: '/inventory/hubs', count: null },
    { key: 'overview', screen: 'inventory-home', href: '/inventory', count: null },
    {
      key: 'value',
      screen: 'inventory-valuation',
      href: `/inventory/valuation?${of}`,
      count: null,
    },
  ] as const;
  return (
    <PageTabs label={t('label')}>
      {tabs
        .filter((tab) => open.has(tab.screen))
        .map((tab) => {
          const count = tabCount(tab.count);
          const urgent = tab.key === 'low' && lowIsYours && (tab.count ?? 0) > 0;
          return (
            <PageTab
              key={tab.key}
              current={tab.key === current}
              asChild
              {...(count === undefined ? {} : { count })}
              {...(urgent ? { urgentText: t('lowUrgent') } : {})}
            >
              <Link href={tab.href.replace(/[?&]$/, '') as Route}>{t(tab.key)}</Link>
            </PageTab>
          );
        })}
    </PageTabs>
  );
}
