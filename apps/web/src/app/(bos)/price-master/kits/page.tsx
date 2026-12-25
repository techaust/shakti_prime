import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PricedListPage } from '../../../../components/pricing/priced-list-page';
import { navRequires } from '../../../../nav';
import { screenTitle } from '../../../../screens/access';
import type { AddressParams } from '../../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('price-master'),
    (await getTranslations('priceMaster'))('views.kits'),
  );
}

/** Prices and items: the kits with their prices (`PricedListPage`). */
export default function KitPricesPage({ searchParams }: { searchParams: Promise<AddressParams> }) {
  return <PricedListPage kind="kits" searchParams={searchParams} />;
}
