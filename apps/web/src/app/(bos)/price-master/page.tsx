import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PricedListPage } from '../../../components/pricing/priced-list-page';
import { navRequires } from '../../../nav';
import { screenTitle } from '../../../screens/access';
import type { AddressParams } from '../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('price-master'), (await getTranslations('priceMaster'))('title'));
}

/** Prices and items: the items with their prices (`PricedListPage`). */
export default function PricesPage({ searchParams }: { searchParams: Promise<AddressParams> }) {
  return <PricedListPage kind="items" searchParams={searchParams} />;
}
