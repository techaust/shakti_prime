import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PricedListPage } from '../../../components/pricing/priced-list-page';
import { navRequires } from '../../../nav';
import { screenAccess, screenTitle } from '../../../screens/access';
import { leadKeeperToCatalogue } from '../../../screens/items-access';
import type { AddressParams } from '../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('price-master'), (await getTranslations('priceMaster'))('title'));
}

/** Prices and items: the items with their prices (`PricedListPage`). */
export default async function PricesPage({
  searchParams,
}: {
  searchParams: Promise<AddressParams>;
}) {
  // An old address may bring whoever keeps the catalogue and reads no price here: led on first.
  await leadKeeperToCatalogue('', await searchParams);
  await screenAccess(navRequires('price-master'));
  return <PricedListPage kind="items" searchParams={searchParams} />;
}
